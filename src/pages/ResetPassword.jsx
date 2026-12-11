import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { updatePasswordFromResetLink, verifyPasswordResetLink } from '../services/authService'

const getActionCode = (location) => {
  const locationParams = new URLSearchParams(location.search)
  const codeFromLocation = locationParams.get('oobCode')
  if (codeFromLocation) return codeFromLocation

  const hashQuery = location.hash.split('?')[1] || ''
  return new URLSearchParams(hashQuery).get('oobCode') || ''
}

const isValidNewPassword = (password) =>
  password.length >= 8 &&
  /[a-z]/.test(password) &&
  /[A-Z]/.test(password) &&
  /\d/.test(password)

function ResetPassword() {
  const location = useLocation()
  const actionCode = getActionCode(location)
  const [step, setStep] = useState(actionCode ? 'checking' : 'invalid')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(
    actionCode ? '' : 'This password reset link is missing its verification code. Request a new reset link.'
  )

  useEffect(() => {
    if (!actionCode) return undefined

    let active = true
    verifyPasswordResetLink(actionCode)
      .then(() => {
        if (active) setStep('password')
      })
      .catch((verifyError) => {
        if (!active) return
        setError(verifyError.message || 'This password reset link is invalid or expired. Request a new reset link.')
        setStep('invalid')
      })

    return () => {
      active = false
    }
  }, [actionCode])

  const savePassword = async (event) => {
    event.preventDefault()
    setError('')

    if (password !== confirmation) {
      setError('The passwords do not match.')
      return
    }
    if (!isValidNewPassword(password)) {
      setError('Use at least 8 characters with uppercase, lowercase, and a number.')
      return
    }

    setLoading(true)
    try {
      await updatePasswordFromResetLink(actionCode, password)
      setStep('complete')
    } catch (resetError) {
      setError(resetError.message || 'Unable to update your password. Request a new reset link and try again.')
      if (resetError.message?.includes('invalid, expired, or already used')) {
        setStep('invalid')
      }
    } finally {
      setLoading(false)
    }
  }

  const title = {
    checking: 'Checking reset link...',
    password: 'Choose a new password',
    complete: 'Password updated',
    invalid: 'Reset link unavailable',
  }[step]

  return (
    <div className="container page-section">
      <section className="auth-box reset-flow">
        <p className="reset-flow-kicker">ACCOUNT RECOVERY</p>
        <h1>{title}</h1>

        {step === 'checking' && <p className="small-text">Please wait while we verify your password reset link.</p>}
        {step === 'password' && <>
          <p className="small-text">Choose a new password for your account.</p>
          <form onSubmit={savePassword}>
            <div className="form-grid">
              <div className="form-group full">
                <label htmlFor="new-password">New password</label>
                <input id="new-password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} />
              </div>
              <div className="form-group full">
                <label htmlFor="confirm-password">Confirm new password</label>
                <input id="confirm-password" type="password" autoComplete="new-password" required minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} />
              </div>
            </div>
            <button className="primary-btn" type="submit" disabled={loading}>
              {loading ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </>}

        {step === 'complete' && <p className="success-message" role="status">Your password has been reset successfully. You can now log in with your new password.</p>}
        {error && <div className="error-message" role="alert">{error}</div>}

        {(step === 'invalid' || step === 'complete') && <div className="auth-actions reset-back-link">
          {step === 'invalid'
            ? <Link to="/forgot-password" className="primary-btn">Request a new reset link</Link>
            : <Link to="/login/student" className="primary-btn">Return to Login</Link>}
        </div>}
      </section>
    </div>
  )
}

export default ResetPassword
