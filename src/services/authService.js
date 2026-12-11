
import {
  confirmPasswordReset as firebaseConfirmPasswordReset,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail as firebaseSendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyPasswordResetCode as firebaseVerifyPasswordResetCode,
} from 'firebase/auth'

import { httpsCallable } from 'firebase/functions'

import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  updateDoc,
} from 'firebase/firestore'

import {
  auth,
  db,
  functions,
  firebaseConfigured,
} from '../firebase/firebaseConfig'

// ============================================================
// FIREBASE CHECK
// ============================================================

const ensureFirebaseReady = () => {
  if (!firebaseConfigured || !auth || !db) {
    throw new Error(
      'Firebase is not configured yet. Check your Firebase environment settings.'
    )
  }
}

const ensureFirebaseAuthReady = () => {
  if (!firebaseConfigured || !auth) {
    throw new Error(
      'Firebase Authentication is not configured.'
    )
  }
}

// ============================================================
// AUTH ERROR MESSAGES
// ============================================================

const getFirebaseAuthErrorMessage = (
  error,
  fallback = 'Unable to complete this request.'
) => {
  const messages = {
    'auth/email-already-in-use':
      'This PSG Tech email is already registered.',
    'auth/invalid-email':
      'Please enter a valid PSG Tech email address.',
    'auth/weak-password':
      'Your password is too weak. Choose a stronger password.',
    'auth/network-request-failed':
      'Network error. Check your internet connection.',
    'auth/too-many-requests':
      'Too many requests. Please try again later.',
    'auth/invalid-credential':
      'Invalid email or password.',
    'auth/user-not-found':
      'No account was found with this email.',
    'auth/wrong-password':
      'Incorrect password.',
  }

  return messages[error?.code] || error?.message || fallback
}

// ============================================================
// VALIDATION
// ============================================================

export const isValidPsgTechEmail = (email = '') =>
  /^[A-Za-z0-9._%+-]+@psgtech\.ac\.in$/i.test(email.trim())

export const isValidIndianPhone = (phone = '') => {
  const cleaned = String(phone || '').trim()

  return /^\d{10}$/.test(cleaned) ||
    /^\+91\d{10}$/.test(cleaned)
}

// ============================================================
// REGISTER STUDENT
// ============================================================

export const registerStudent = async ({
  fullName,
  department,
  block,
  registerNumber,
  email,
  phone,
  password,
}) => {
  ensureFirebaseReady()

  const normalizedEmail = String(email || '').trim().toLowerCase()

  if (!isValidPsgTechEmail(normalizedEmail)) {
    throw new Error(
      'Use a valid PSG Tech email ending with @psgtech.ac.in'
    )
  }

  if (!isValidIndianPhone(phone)) {
    throw new Error('Enter a valid Indian phone number')
  }

  try {
    const userCredential = await createUserWithEmailAndPassword(
      auth,
      normalizedEmail,
      password
    )

    const { user } = userCredential

    await updateProfile(user, {
      displayName: fullName.trim(),
    })

    const now = new Date().toISOString()

    const profilePayload = {
      uid: user.uid,
      fullName: fullName.trim(),
      displayName: fullName.trim(),
      department: department?.trim() || 'CSE',
      block: block?.trim() || '',
      registerNumber: registerNumber?.trim() || '',
      email: normalizedEmail,
      phone: phone?.trim() || '',
      role: 'student',
      emailVerified: false,
      status: 'active',
      yearOfStudy: '',
      location: 'Campus',
      bio: 'Campus student selling and buying useful items.',
      createdAt: now,
      updatedAt: now,
    }

    await setDoc(doc(db, 'users', user.uid), profilePayload)

    try {
      await sendEmailVerification(user)
    } catch (verificationError) {
      console.error('Verification email error:', verificationError)
      throw new Error(
        `Account created, but verification email failed: ${
          verificationError.code || 'unknown error'
        }`
      )
    }

    return user
  } catch (error) {
    throw new Error(
      getFirebaseAuthErrorMessage(
        error,
        'Unable to create account right now.'
      )
    )
  }
}

// ============================================================
// LOGIN
// ============================================================

export const loginStudent = async (email, password) => {
  ensureFirebaseReady()

  const normalizedEmail = String(email || '').trim().toLowerCase()

  const result = await signInWithEmailAndPassword(
    auth,
    normalizedEmail,
    password
  )

  return result.user
}

// ============================================================
// LOGOUT
// ============================================================

export const logoutStudent = async () => {
  ensureFirebaseReady()
  await signOut(auth)
}

// ============================================================
// PASSWORD RESET
// ============================================================

const passwordResetSuccessMessage =
  'If an account exists for this email, a password reset link has been sent. Please check your inbox and spam folder.'

const getPasswordResetErrorMessage = (error, operation) => {
  const code = error?.code || ''

  const invalidLinkMessage =
    'This password reset link is invalid, expired, or already used. Request a new reset link.'

  const messages = {
    'auth/invalid-email':
      'Enter a valid PSG Tech email address.',
    'auth/network-request-failed':
      'Network error. Check your internet connection and try again.',
    'auth/too-many-requests':
      'Too many attempts. Please wait and try again later.',
    'auth/invalid-action-code': invalidLinkMessage,
    'auth/expired-action-code': invalidLinkMessage,
    'auth/user-disabled': invalidLinkMessage,
    'auth/user-not-found': invalidLinkMessage,
    'auth/weak-password':
      'Choose a stronger password.',
    'auth/operation-not-allowed':
      'Enable Email/Password in Firebase Authentication.',
    'auth/invalid-api-key':
      'Firebase Authentication API key is invalid.',
    'auth/configuration-not-found':
      'Firebase password reset is not configured.',
    'auth/app-not-authorized':
      'This application is not authorized in Firebase.',
    'auth/internal-error':
      'Firebase could not process this request. Try again later.',
    'auth/unauthorized-domain':
      'Add this website domain to Firebase Authorized domains.',
  }

  return messages[code] || (
    operation === 'request'
      ? 'Unable to send a reset link. Please try again later.'
      : invalidLinkMessage
  )
}

// Send a reset email using Firebase's default handler.
// This function does not require mobile verification.

export const sendPasswordResetLink = async (email) => {
  ensureFirebaseAuthReady()

  const normalizedEmail = String(email || '').trim().toLowerCase()

  if (!isValidPsgTechEmail(normalizedEmail)) {
    throw new Error('Enter a valid PSG Tech email address.')
  }

  try {
    await firebaseSendPasswordResetEmail(
      auth,
      normalizedEmail
    )

    return passwordResetSuccessMessage
  } catch (error) {
    console.error('Firebase password reset error:', error)

    throw new Error(
      getPasswordResetErrorMessage(error, 'request')
    )
  }
}

// Verify the reset code from Firebase's reset link.

export const verifyPasswordResetLink = async (code) => {
  ensureFirebaseAuthReady()

  try {
    return await firebaseVerifyPasswordResetCode(auth, code)
  } catch (error) {
    console.error('Reset link verification error:', error)

    throw new Error(
      getPasswordResetErrorMessage(error, 'verify')
    )
  }
}

// Update the password in Firebase Authentication.

export const updatePasswordFromResetLink = async (
  code,
  password
) => {
  ensureFirebaseAuthReady()

  try {
    await firebaseConfirmPasswordReset(auth, code, password)
  } catch (error) {
    console.error('Password update error:', error)

    throw new Error(
      getPasswordResetErrorMessage(error, 'update')
    )
  }
}

// ============================================================
// PROFILE PHONE VERIFICATION
// Retained for other parts of the application.
// Not used by password reset.
// ============================================================

const callAuthFunction = async (name, payload) => {
  ensureFirebaseAuthReady()

  if (!functions) {
    throw new Error(
      'Phone verification is not configured.'
    )
  }

  try {
    const result = await httpsCallable(functions, name)(payload)
    return result.data
  } catch (error) {
    console.error('Phone verification error:', error)
    throw new Error(
      error?.message || 'Unable to complete this request.'
    )
  }
}

export const startProfilePhoneVerification = () =>
  callAuthFunction('startProfilePhoneVerification', {})

export const confirmProfilePhoneVerification = (code) =>
  callAuthFunction('confirmProfilePhoneVerification', { code })

// ============================================================
// GET SINGLE USER PROFILE
// ============================================================

export const getUserProfile = async (uid) => {
  ensureFirebaseReady()

  if (!uid) return null

  const profileRef = doc(db, 'users', uid)
  const snapshot = await getDoc(profileRef)

  return snapshot.exists() ? snapshot.data() : null
}

// ============================================================
// UPDATE USER PROFILE
// ============================================================

export const updateUserProfile = async (uid, updates = {}) => {
  ensureFirebaseReady()

  if (!uid) {
    throw new Error('User ID is required to update the profile.')
  }

  const profileRef = doc(db, 'users', uid)

  await updateDoc(profileRef, {
    ...updates,
    updatedAt: new Date().toISOString(),
  })

  return getUserProfile(uid)
}

// ============================================================
// GET ALL STUDENTS
// ============================================================

export const getAllStudents = async () => {
  ensureFirebaseReady()

  const snapshot = await getDocs(collection(db, 'users'))

  return snapshot.docs
    .map((docSnapshot) => ({
      id: docSnapshot.id,
      ...docSnapshot.data(),
    }))
    .filter((user) => user.role === 'student')
}

// ============================================================
// GET ALL USERS
// ============================================================

export const getAllUsers = async () => {
  ensureFirebaseReady()

  const snapshot = await getDocs(collection(db, 'users'))

  return snapshot.docs.map((docSnapshot) => ({
    id: docSnapshot.id,
    ...docSnapshot.data(),
  }))
}

// ============================================================
// GET ADMIN USERS
// ============================================================

export const getAllAdmins = async () => {
  ensureFirebaseReady()

  const snapshot = await getDocs(collection(db, 'users'))

  return snapshot.docs
    .map((docSnapshot) => ({
      id: docSnapshot.id,
      ...docSnapshot.data(),
    }))
    .filter((user) => user.role === 'admin')
}

// ============================================================
// GET STUDENT SUMMARY
// ============================================================

export const getStudentSummary = (profile = {}) => ({
  fullName: profile.fullName || profile.displayName || 'Student',
  email: profile.email || '',
  phone: profile.phone || '',
  department: profile.department || 'CSE',
  block: profile.block || '',
  registerNumber: profile.registerNumber || '',
  location: profile.location || 'Campus',
})
