const { test } = require('node:test');
const assert = require('node:assert/strict');
const nodemailer = require('nodemailer');
const { configuration, sendResetEmail } = require('../src/infrastructure/email/passwordResetMailer');
const settings = { EMAIL_USER: 'sender@example.test', EMAIL_PASSWORD: 'test pass word only', PASSWORD_RESET_ORIGIN: 'http://localhost:3000' };

test('reset links require a trusted origin and HTTPS outside local development', () => {
  assert.equal(configuration(settings).origin, 'http://localhost:3000');
  for (const origin of ['http://evil.example', 'https://shop.example/path', 'https://user:password@shop.example', 'javascript:alert(1)', 'https://shop.example/#token=x']) {
    assert.throws(() => configuration({ ...settings, PASSWORD_RESET_ORIGIN: origin }));
  }
  assert.throws(() => configuration({ ...settings, NODE_ENV: 'production' }));
  assert.equal(configuration({ ...settings, NODE_ENV: 'production', PASSWORD_RESET_ORIGIN: 'https://shop.example' }).origin, 'https://shop.example');
});

test('mailer uses TLS, private credentials and a single recipient without logging content', async t => {
  const before = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  let transportOptions, message, closed = false;
  t.mock.method(nodemailer, 'createTransport', options => {
    transportOptions = options;
    return { sendMail: async mail => { message = mail; }, close: () => { closed = true; } };
  });
  try {
    await sendResetEmail({ to: 'customer@example.test', url: 'http://localhost:3000/auth/reset-password#token=synthetic' });
    assert.equal(transportOptions.host, 'smtp.gmail.com');
    assert.equal(transportOptions.secure, true);
    assert.equal(transportOptions.port, 465);
    assert.equal(transportOptions.auth.pass, 'testpasswordonly');
    assert.equal(transportOptions.logger, false);
    assert.equal(transportOptions.debug, false);
    assert.equal(message.to, 'customer@example.test');
    assert.match(message.text, /30 minutos/);
    assert.match(message.text, /#token=synthetic/);
    assert.ok(closed);
  } finally { for (const [key, value] of Object.entries(before)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
});
