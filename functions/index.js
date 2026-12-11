import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore'
import { defineSecret } from 'firebase-functions/params'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions'
import { hashSecret, maskPhone, normalizePhone } from './security.js'

initializeApp()

const db = getFirestore()
const smsAccountSid = defineSecret('TWILIO_ACCOUNT_SID')
const smsAuthToken = defineSecret('TWILIO_AUTH_TOKEN')
const smsVerifyServiceSid = defineSecret('TWILIO_VERIFY_SERVICE_SID')

const PHONE_OTP_TTL_MS = 10 * 60 * 1000
const RESEND_COOLDOWN_MS = 60 * 1000
const MAX_OTP_ATTEMPTS = 5

const timestampNow = () => Date.now()
const timestampMillis = (value) =>
  typeof value?.toMillis === 'function' ? value.toMillis() : Number(value)

const requireSmsConfiguration = () => {
  const accountSid = smsAccountSid.value()
  const authToken = smsAuthToken.value()
  const serviceSid = smsVerifyServiceSid.value()

  if (!accountSid || !authToken || !serviceSid) {
    throw new HttpsError('failed-precondition', 'SMS OTP is not configured. Contact the administrator.')
  }

  return { accountSid, authToken, serviceSid }
}

const providerRequest = async (url, values, accountSid, authToken) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(values),
  })

  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error('SMS provider request failed')
  return result
}

const sendSmsCode = async (phone) => {
  const { accountSid, authToken, serviceSid } = requireSmsConfiguration()
  await providerRequest(
    `https://verify.twilio.com/v2/Services/${serviceSid}/Verifications`,
    { To: phone, Channel: 'sms' },
    accountSid,
    authToken
  )
}

const checkSmsCode = async (phone, code) => {
  const { accountSid, authToken, serviceSid } = requireSmsConfiguration()
  const result = await providerRequest(
    `https://verify.twilio.com/v2/Services/${serviceSid}/VerificationCheck`,
    { To: phone, Code: code },
    accountSid,
    authToken
  )
  return result.status === 'approved'
}

const consumeRateLimit = async (key, maximum, windowMs) => {
  const ref = db.collection('securityRateLimits').doc(hashSecret(key))
  const now = timestampNow()

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref)
    const current = snapshot.exists ? snapshot.data() : {}
    const activeWindow = Number(current.windowStartedAt) > now - windowMs
    const count = activeWindow ? Number(current.count || 0) : 0

    if (count >= maximum) return false

    transaction.set(ref, {
      windowStartedAt: activeWindow ? current.windowStartedAt : now,
      count: count + 1,
      expiresAt: Timestamp.fromMillis(now + windowMs),
    })
    return true
  })
}

export const startProfilePhoneVerification = onCall(
  { secrets: [smsAccountSid, smsAuthToken, smsVerifyServiceSid] },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to verify your profile phone number.')
    const uid = request.auth.uid
    const user = await getAuth().getUser(uid)
    if (!user.emailVerified) throw new HttpsError('failed-precondition', 'Verify your email before verifying your phone number.')

    const profileRef = db.collection('users').doc(uid)
    const profileSnapshot = await profileRef.get()
    const profile = profileSnapshot.exists ? profileSnapshot.data() : null
    const phone = normalizePhone(profile?.phone)
    if (!phone || profile.status === 'blocked') throw new HttpsError('failed-precondition', 'Add a valid Indian mobile number to your profile first.')

    const allowed = await consumeRateLimit(`profile-phone:${uid}`, 3, 60 * 60 * 1000)
    if (!allowed) throw new HttpsError('resource-exhausted', 'Too many phone verification requests. Try again later.')

    const challengeRef = db.collection('phoneVerificationChallenges').doc(uid)
    const now = timestampNow()
    await db.runTransaction(async (transaction) => {
      const previous = await transaction.get(challengeRef)
      if (previous.exists && now - Number(previous.data().lastSentAt || 0) < RESEND_COOLDOWN_MS) {
        throw new HttpsError('resource-exhausted', 'Please wait before requesting another OTP.')
      }
      transaction.set(challengeRef, {
        phoneHash: hashSecret(phone),
        expiresAt: Timestamp.fromMillis(now + PHONE_OTP_TTL_MS),
        attempts: 0,
        lastSentAt: now,
      })
    })
    try {
      await sendSmsCode(phone)
    } catch {
      await challengeRef.delete()
      logger.error('Profile phone verification SMS delivery failed')
      throw new HttpsError('unavailable', 'SMS OTP is not configured or is unavailable. Contact the administrator.')
    }
    return { message: `A verification code was sent to ${maskPhone(phone)}.` }
  }
)

export const confirmProfilePhoneVerification = onCall(
  { secrets: [smsAccountSid, smsAuthToken, smsVerifyServiceSid] },
  async (request) => {
    if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Sign in to verify your profile phone number.')
    const uid = request.auth.uid
    const code = String(request.data?.code || '').trim()
    if (!/^\d{4,10}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the OTP from your SMS.')

    const challengeRef = db.collection('phoneVerificationChallenges').doc(uid)
    const now = timestampNow()
    const challenge = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(challengeRef)
      const current = snapshot.exists ? snapshot.data() : null
      if (!current || timestampMillis(current.expiresAt) <= now) {
        throw new HttpsError('failed-precondition', 'The phone verification code expired. Request another code.')
      }
      if (current.attempts >= MAX_OTP_ATTEMPTS) {
        throw new HttpsError('resource-exhausted', 'Too many incorrect OTP attempts. Request another code later.')
      }
      transaction.update(challengeRef, { attempts: current.attempts + 1 })
      return current
    })

    const profileRef = db.collection('users').doc(uid)
    const profileSnapshot = await profileRef.get()
    const phone = normalizePhone(profileSnapshot.data()?.phone)
    if (!phone || hashSecret(phone) !== challenge.phoneHash) {
      await challengeRef.delete()
      throw new HttpsError('failed-precondition', 'The profile phone number changed. Request a new verification code.')
    }

    let approved = false
    try {
      approved = await checkSmsCode(phone, code)
    } catch {
      throw new HttpsError('unavailable', 'Unable to verify the OTP right now. Please try again.')
    }
    if (!approved) throw new HttpsError('unauthenticated', 'That OTP is incorrect, expired, or already used.')

    await db.runTransaction(async (transaction) => {
      const [currentProfile, currentChallenge] = await Promise.all([
        transaction.get(profileRef),
        transaction.get(challengeRef),
      ])
      if (!currentProfile.exists || !currentChallenge.exists || timestampMillis(currentChallenge.data().expiresAt) <= timestampNow()) {
        throw new HttpsError('failed-precondition', 'The phone verification code expired. Request another code.')
      }
      const currentPhone = normalizePhone(currentProfile.data().phone)
      if (!currentPhone || hashSecret(currentPhone) !== currentChallenge.data().phoneHash) {
        throw new HttpsError('failed-precondition', 'The profile phone number changed. Request a new verification code.')
      }
      transaction.update(profileRef, {
        phoneVerified: true,
        phoneVerifiedAt: FieldValue.serverTimestamp(),
      })
      transaction.delete(challengeRef)
    })

    return { verified: true }
  }
)