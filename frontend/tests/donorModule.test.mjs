import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_DONATION_PHOTO_BYTES,
  resolveImageContentType,
  validateDonationForm,
  validatePhotoFile,
} from '../src/utils/donationValidation.js'

test('resolveImageContentType normalizes JPEG/PNG/WebP and rejects unsupported files', () => {
  assert.equal(resolveImageContentType({ type: 'image/jpeg', name: 'a.jpg' }), 'image/jpeg')
  assert.equal(resolveImageContentType({ type: 'image/jpg', name: 'a.jpg' }), 'image/jpeg')
  assert.equal(resolveImageContentType({ type: 'IMAGE/PNG', name: 'b.png' }), 'image/png')
  assert.equal(resolveImageContentType({ type: '', name: 'c.webp' }), 'image/webp')
  assert.equal(resolveImageContentType({ type: 'application/pdf', name: 'doc.pdf' }), '')
  assert.equal(resolveImageContentType({ type: 'image/svg+xml', name: 'icon.svg' }), '')
})

test('validatePhotoFile enforces supported types and 1 byte to 5 MB limit', () => {
  assert.equal(validatePhotoFile({ type: 'image/jpeg', size: 1024, name: 'ok.jpg' }).ok, true)
  assert.equal(validatePhotoFile({ type: 'image/png', size: MAX_DONATION_PHOTO_BYTES, name: 'max.png' }).ok, true)
  assert.equal(validatePhotoFile({ type: 'image/jpeg', size: 0, name: 'empty.jpg' }).ok, false)
  assert.equal(validatePhotoFile({ type: 'image/jpeg', size: MAX_DONATION_PHOTO_BYTES + 1, name: 'big.jpg' }).ok, false)
  assert.equal(validatePhotoFile({ type: 'image/gif', size: 512, name: 'anim.gif' }).ok, false)
})

test('validateDonationForm accepts valid payload and trims strings', () => {
  const res = validateDonationForm({
    category: 'Blankets',
    condition: 'Gently Used',
    title: '  10 Heavy Blankets  ',
    description: '  Clean warm wool blankets  ',
    quantity: '10',
    unit: 'pieces',
    pickupAvailability: 'Flexible',
    city: '  Vijayawada ',
    pickupAddress: '  Near Bus Stand  ',
  })
  assert.equal(res.ok, true)
  assert.deepEqual(res.payload, {
    category: 'Blankets',
    condition: 'Gently Used',
    title: '10 Heavy Blankets',
    description: 'Clean warm wool blankets',
    quantity: 10,
    unit: 'pieces',
    pickupAvailability: 'Flexible',
    city: 'Vijayawada',
    pickupAddress: 'Near Bus Stand',
  })
})

test('validateDonationForm rejects invalid quantity, category, or short fields', () => {
  const badQty = validateDonationForm({
    category: 'Blankets',
    condition: 'New',
    title: 'Warm Blankets',
    description: 'Warm',
    quantity: '2.5',
    unit: 'pieces',
    pickupAvailability: 'Flexible',
    city: 'Sydney',
    pickupAddress: '10 Pitt St',
  })
  assert.equal(badQty.ok, false)

  const badCat = validateDonationForm({
    category: '',
    condition: 'New',
    title: 'Warm Blankets',
    description: 'Warm',
    quantity: '5',
    unit: 'pieces',
    pickupAvailability: 'Flexible',
    city: 'Sydney',
    pickupAddress: '10 Pitt St',
  })
  assert.equal(badCat.ok, false)
})
