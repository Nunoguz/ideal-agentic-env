# E-mail templates

Mail programs are not browsers: Outlook on Windows draws with an old engine, Gmail removes parts of the styles, and most programs hide pictures
at first. Sending, retries and bounces are in the backend stacks' `service-feature` skill. This is the message itself.

## Rules

- **It works without pictures and styles:** the sender, the reason and the one action are text.
- **One message, one purpose, one button.** The subject says it; the hidden first line adds to it and does not repeat it.
- **Table layout,** one column, 600 pixels at most, styles written into the elements, fixed values. Tokens do not work here: keep one module with the
  values of `DESIGN.md` for mails, and add it to `design.tokenFiles`, or `token-lint` stops them.
- **The button** is a colored table cell with a link in it. Its address also stands in the text version.
- **Dark mode:** `color-scheme` in the head, no black text without a background, a logo that is visible on dark. Some programs turn the colors
  around themselves; look at both.
- **A text version** with the same content and links.
- **Personal data:** none in the subject, the first line or an address in a link. A link that signs in or resets works once and for a short time. No
  invisible picture that reports the opening without consent.
- **Marketing** needs consent, the sender's identity, and a way out that works with one click (`List-Unsubscribe` and
  `List-Unsubscribe-Post`), also visible in the text. An order confirmation is not the place for advertising.
- **Languages:** the person's, with `lang` on `<html>`; dates written out.

## Check

`node "<the ui-build skill's directory>/scripts/mail-check.mjs" <rendered file>.html` reads the finished HTML with invented data. It fails on what mail
programs remove, on pictures without `alt` or width, unsafe addresses, a missing text version and more than 102 KB. It cannot see how Outlook
draws the message: send it to real accounts (Outlook on Windows, Gmail on Android, Apple Mail) before the first use, and say so when nobody did.

## Example

The example passes `mail-check`, and was opened in Chromium and WebKit in both schemes. It was not sent to a mail program.

```html file=design-patterns/mail.html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <meta name="color-scheme" content="light dark" />
    <meta name="supported-color-schemes" content="light dark" />
    <title>Your order is on its way</title>
    <style>
      @media (prefers-color-scheme: dark) {
        .page, .card { background: #171a20 !important; }
        .text { color: #e8ebf0 !important; }
        .small { color: #a3acb9 !important; }
      }
    </style>
  </head>
  <body class="page" style="margin: 0; background: #f6f7f9">
    <div style="display: none; max-height: 0; overflow: hidden">It should arrive on Tuesday. You can follow it here.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td align="center" style="padding: 24px 12px">
          <table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px; background: #ffffff">
            <tr>
              <td class="text" style="padding: 32px; font: 16px/1.5 system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; color: #15181d">
                <img src="https://www.example.com/mail/logo.png" width="120" height="32" alt="Harbour Shop" style="display: block; border: 0" />
                <h1 style="font-size: 22px; line-height: 1.25; margin: 24px 0 8px">Your order is on its way</h1>
                <p style="margin: 0 0 24px">It should arrive on Tuesday, 29 December.</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="background: #0b5cad; border-radius: 4px">
                      <a href="https://www.example.com/orders/track" style="display: inline-block; padding: 12px 24px; color: #ffffff; text-decoration: none; font-weight: 500">Follow the delivery</a>
                    </td>
                  </tr>
                </table>
                <p class="small" style="margin: 32px 0 0; font-size: 14px; color: #4f5866">You get this message because you placed an order. Harbour Shop, 1 Quay Street, Example Town.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>
```
