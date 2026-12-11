
import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  isValidPsgTechEmail,
  sendPasswordResetLink,
} from '../services/authService'

function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setMessage('')

    const normalizedEmail = email.trim().toLowerCase()

    if (!normalizedEmail) {
      setError('Enter your PSG Tech email address.')
      return
    }

    if (!isValidPsgTechEmail(normalizedEmail)) {
      setError('Enter a valid PSG Tech email address.')
      return
    }

    setLoading(true)

    try {
      const successMessage =
        await sendPasswordResetLink(normalizedEmail)

      setMessage(
        successMessage ||
          'If an account exists for this email, a password-reset link has been sent. Please check your inbox and spam folder.'
      )
      setEmail('')
    } catch (requestError) {
      console.error('Password reset error:', requestError)

      setError(
        requestError?.message ||
          'Unable to send the reset email. Please try again later.'
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="container page-section">
      <section className="auth-box reset-flow">
        <p className="reset-flow-kicker">ACCOUNT RECOVERY</p>

        <h1>Forgot password?</h1>

        <p className="reset-flow-copy">
          Enter your PSG Tech email address. We will send you a link to reset your password.
        </p>

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        {message && (
          <div className="success-message" role="status">
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-grid reset-flow-grid">
            <div className="form-group full reset-flow-email-group">
              <label htmlFor="reset-email">
                PSG Tech Email
              </label>

              <input
                id="reset-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="25mx205@psgtech.ac.in"
                disabled={loading}
              />
            </div>
          </div>

          <div className="auth-actions reset-flow-actions">
            <button
              className="primary-btn reset-flow-submit"
              type="submit"
              disabled={loading}
            >
              {loading ? 'Sending...' : 'Send reset link'}
            </button>

            <Link
              to="/login/student"
              className="reset-flow-back-link"
            >
              Back to login
            </Link>
          </div>
        </form>
      </section>
    </div>
  )
}

export default ForgotPassword
