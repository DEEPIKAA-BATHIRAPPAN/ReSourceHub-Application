import assert from 'node:assert/strict'
import test from 'node:test'
import {
  hashSecret,
  maskPhone,
  normalizePhone,
} from '../security.js'

test('hashes are deterministic one-way digests', () => {
  assert.equal(hashSecret('test-secret'), hashSecret('test-secret'))
  assert.notEqual(hashSecret('test-secret'), 'test-secret')
  assert.notEqual(hashSecret('test-secret'), hashSecret('different-secret'))
})

test('phone normalization accepts the registration formats and masks the value', () => {
  assert.equal(normalizePhone('98765 43210'), '+919876543210')
  assert.equal(normalizePhone('+91 98765-43210'), '+919876543210')
  assert.equal(normalizePhone('12345'), null)
  assert.equal(maskPhone('+919876543210'), '******3210')
})
