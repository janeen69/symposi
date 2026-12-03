import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ResendMailer } from './resend-mailer';

const mail = { to: 'someone@example.test', subject: 'Code', text: 'Your code is 123456' };

test('posts to Resend with the bearer key and the message', async () => {
  let seen: { url: string; headers: Record<string, string>; body: string } | undefined;
  const mailer = new ResendMailer('re_key', 'Symposi <a@b.test>', async (url, init) => {
    seen = { url, headers: init.headers, body: init.body };
    return { ok: true, status: 200 };
  });
  await mailer.send(mail);
  assert.equal(seen?.url, 'https://api.resend.com/emails');
  assert.equal(seen?.headers.Authorization, 'Bearer re_key');
  const body = JSON.parse(seen!.body);
  assert.deepEqual(body.to, ['someone@example.test']);
  assert.equal(body.from, 'Symposi <a@b.test>');
});

test('a failed send throws without leaking the key, address or code', async () => {
  const mailer = new ResendMailer('re_secret_key', 'a@b.test', async () => ({ ok: false, status: 422 }));
  await assert.rejects(() => mailer.send(mail), (err: Error) => {
    assert.match(err.message, /422/);
    for (const secret of ['re_secret_key', 'someone@example.test', '123456']) assert.ok(!err.message.includes(secret));
    return true;
  });
});
