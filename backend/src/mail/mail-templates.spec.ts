import { escapeHtml, MailTemplates } from './mail-templates';

describe('MailTemplates', () => {
  const templates = new MailTemplates('https://antiqo.test');

  it('escapes text that came from a user', () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe(
      '&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;',
    );
    const { html } = templates.render({
      kind: 'welcome',
      to: 'a@b.test',
      name: '<script>alert(1)</script>',
    });
    expect(html).toContain('Hi &lt;script&gt;alert(1)&lt;/script&gt;,');
    expect(html).not.toContain('<script>');
  });

  it('links the reset page with the token', () => {
    const mail = templates.render({
      kind: 'password-reset',
      to: 'a@b.test',
      token: 'abc123',
    });
    expect(mail.subject).toBe('Reset your Antiqo password');
    expect(mail.html).toContain(
      'https://antiqo.test/reset-password?token=abc123',
    );
  });

  it('gives every kind of email a subject', () => {
    const subjects = [
      templates.render({ kind: 'verify-email', to: 'a', token: 't' }),
      templates.render({ kind: 'welcome', to: 'a', name: 'Nusrat' }),
      templates.render({
        kind: 'order-confirmation',
        to: 'a',
        orderId: 7,
        total: '1200.00',
      }),
      templates.render({
        kind: 'return-update',
        to: 'a',
        returnId: 3,
        status: 'approved',
      }),
    ].map((mail) => mail.subject);
    expect(subjects).toEqual([
      'Verify your Antiqo email',
      'Welcome to Antiqo',
      'Your Antiqo order #7',
      'Your Antiqo return #3',
    ]);
  });
});
