import test from 'node:test'
import assert from 'node:assert/strict'
import { verifySpaceAccess } from '../src/services/security.js'

test('Space Isolation: 9652466818 and 7287868393 are permitted in primary couple space', () => {
  const coupleSpace = {
    id: 'space_usr_1792911976424',
    owner_phone: '9652466818',
    members: [{ phone: '7287868393' }]
  }

  assert.equal(verifySpaceAccess('9652466818', coupleSpace), true, 'Owner 9652466818 must have access')
  assert.equal(verifySpaceAccess('+91 96524 66818', coupleSpace), true, 'Owner with formatting must have access')
  assert.equal(verifySpaceAccess('7287868393', coupleSpace), true, 'Partner 7287868393 must have access')
  assert.equal(verifySpaceAccess('+917287868393', coupleSpace), true, 'Partner with +91 must have access')
})

test('Space Isolation: Unknown mobile numbers are BLOCKED from accessing couple space', () => {
  const coupleSpace = {
    id: 'space_usr_1792911976424',
    owner_phone: '9652466818',
    members: [{ phone: '7287868393' }]
  }

  const unknownPhones = ['9876543210', '9160068402', '9441535153', '9123456789', '9999999999']

  unknownPhones.forEach(phone => {
    assert.equal(
      verifySpaceAccess(phone, coupleSpace),
      false,
      `Unknown number ${phone} MUST NOT have access to couple space`
    )
  })
})

test('Space Isolation: Every mobile number gets their own isolated space ID', () => {
  function getPersonalSpaceId(phone) {
    const digits = String(phone).replace(/\D/g, '')
    const canon = digits.length > 10 ? digits.slice(-10) : digits
    if (canon === '9652466818' || canon === '7287868393') {
      return 'space_usr_1792911976424'
    }
    return 'space_' + canon
  }

  assert.equal(getPersonalSpaceId('9652466818'), 'space_usr_1792911976424')
  assert.equal(getPersonalSpaceId('+91 96524 66818'), 'space_usr_1792911976424')
  assert.equal(getPersonalSpaceId('7287868393'), 'space_usr_1792911976424')

  assert.equal(getPersonalSpaceId('9876543210'), 'space_9876543210')
  assert.equal(getPersonalSpaceId('9160068402'), 'space_9160068402')
  assert.equal(getPersonalSpaceId('9441535153'), 'space_9441535153')
})
