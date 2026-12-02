import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const source = await readFile(new URL('../../frontend/utils/mutationKeys.js', import.meta.url), 'utf8');
const { prepareMutation, finishMutation } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const json = body => ({ method: 'POST', body: JSON.stringify(body) });
const first = prepareMutation('/api/locations', json({ groupId: 1, detailAddress: 'A' }));
assert.equal(prepareMutation('/api/locations', json({ detailAddress: 'A', groupId: 1 })).key, first.key);
finishMutation(first, null); // Unreadable success/unknown outcome must keep the key.
assert.equal(prepareMutation('/api/locations', json({ groupId: 1, detailAddress: 'A' })).key, first.key);
assert.notEqual(prepareMutation('/api/locations', json({ groupId: 1, detailAddress: 'B' })).key, first.key);
finishMutation(first, { taskId: 10 });
assert.notEqual(prepareMutation('/api/locations', json({ groupId: 1, detailAddress: 'A' })).key, first.key);
assert.equal(prepareMutation('/api/task-progress', json({ progressId: 10 })), null);
assert.equal(prepareMutation('/api/locations/1/status', json({ status: 'complete' })), null);
const multipart = mapUri => ({ method: 'POST', body: { _parts: [
  ['taskId', '10'], ['fieldPhotos', { uri: 'file://photo', name: 'photo.jpg', type: 'image/jpeg' }],
  ['mapImage', { uri: mapUri, name: 'map.jpg' }],
] } });
assert.equal(prepareMutation('/api/task-progress', multipart('file://map1')).key,
  prepareMutation('/api/task-progress', multipart('file://map2')).key);
assert.equal(prepareMutation('/api/locations/photos', { ...multipart('map'), headers: { 'Idempotency-Key': 'explicit-operation' } }).key, 'explicit-operation');
console.log('PASS: unknown-response retry, canonical fields, changed content, explicit new visit, edit exclusion, multipart map recapture, explicit key');
