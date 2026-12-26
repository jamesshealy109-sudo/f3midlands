import test from 'node:test';
import assert from 'node:assert/strict';
import { makeSubmission } from '../src/lib/submissions.ts';

const ao = { name:'Detention',region:'Lexington - SC',code:'34074',url:'https://f3midlands.com/workouts/lexington-detention-34074/' };

test('the webmail copy matches the AO email link and review is the default', () => {
  const draft=makeSubmission(ao,'Test Sender','Morning workout','2026-06-13',false);
  const mail=new URL(draft.href);
  assert.equal(mail.protocol,'mailto:');
  assert.equal(mail.pathname,'f3lexington@gmail.com');
  assert.equal(mail.searchParams.get('subject'),'[F3 Media] [AO 34074] Detention | Lexington - SC | Morning workout | Test Sender');
  assert.equal(mail.searchParams.get('subject'),draft.subject);
  assert.equal(mail.searchParams.get('body').replaceAll('\r\n','\n'),draft.body);
  for(const field of [ao.url,ao.name,ao.region,ao.code,'Test Sender','2026-06-13','Review only']) assert(draft.body.includes(field));
});

test('user text cannot change the recipient, inject parameters or remove the AO prefix', () => {
  const draft=makeSubmission(ao,'Demo & Team\r\ncc=other@example.org','A | B? #1 &bcc=example', '',false);
  const mail=new URL(draft.href);
  assert.equal(mail.pathname,'f3lexington@gmail.com');
  assert.deepEqual([...mail.searchParams.keys()],['subject','body']);
  assert(!draft.subject.match(/[\r\n]/));
  assert.equal(draft.subject.split('|').length,4);
  assert(draft.subject.startsWith('[F3 Media] [AO 34074] Detention'));
});

test('permission changes only the review note and requires an intentional choice',()=>{
  const draft=makeSubmission(ao,'Test Sender','Event','',true);
  assert(draft.body.includes('I have permission'));
  assert(draft.body.includes('Please review before publishing'));
  assert(!draft.body.includes('Review only'));
});
