import { createHash } from 'node:crypto'

export const hashSecret = (secret) =>
  createHash('sha256').update(String(secret)).digest('hex')

export const normalizePhone = (phone = '') => {
  const value = String(phone).replace(/[\s()-]/g, '')
  if (/^\d{10}$/.test(value)) return `+91${value}`
  if (/^\+91\d{10}$/.test(value)) return value
  return null
}

export const maskPhone = (phone) => {
  const normalized = normalizePhone(phone)
  return normalized ? `******${normalized.slice(-4)}` : 'your registered number'
}
