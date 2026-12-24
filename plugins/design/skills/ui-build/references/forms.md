# Forms: layout, words, errors

What the form does (validation, two clicks, lost input) is in stack-web's `feature` skill, `references/forms.md`. This is how it looks and
reads.

## Decide

| Question | Default |
| --- | --- |
| Columns | One. Two only for parts of one thing (first and last name, expiry date and code) |
| Label | Above the field, always visible. A placeholder is no label: it disappears while typing |
| Required or optional | Mark the rarer kind, in words: "(optional)". Better, leave optional fields out |
| Width of a field | As wide as the usual answer; a postcode is not as wide as a street |
| Choice | Up to about five: radio buttons or check boxes, all visible. More: a select. Many: a field that searches |
| On or off that acts at once | A switch. Part of a form that is sent: a check box |
| Dates | Known by heart (birth date): three fields or typing. To pick a day near today: a calendar, and typing still works |
| Long form | Steps with a name each, one topic per step, what was entered stays, a summary at the end |
| The button | Says what happens ("Send invitation"), at the start of the line where the fields begin. "Cancel" is a link, not a second button |

## Pitfalls

- **`width: 100%` plus padding** is wider than its parent. Set `box-sizing: border-box`; the example overflowed by 10 pixels without it.
- **An error shown by color alone,** or far from its field. Put the text at the field, in words that say what to do, and name it with
  `aria-describedby`.
- **Many errors on a long form:** a summary on top with a link to each field, and the focus goes there after sending. For one or two fields the
  focus goes to the first wrong field and no summary is needed.
- **A disabled button until everything is right** does not say what is missing. Let people send, and answer.
- **Hints that disappear** when the error comes. Keep both.
- **`autocomplete` missing:** the browser can then not fill in name, address or one-time code. Set the token of the field's meaning, and
  `inputmode` for the keyboard on a phone.
- **A field below 16 pixels of text** makes iOS zoom in when it gets the focus.

## Example

The example is a file of the marketplace repository (`fixtures/design-patterns/`). It was opened in Chromium and WebKit from 320 to 1280
pixels, light and dark, without an axe finding or sideways scrolling. Take the structure, not the look.

```html file=design-patterns/form.html
<form class="form" novalidate aria-labelledby="form-title">
  <h2 id="form-title">Invite a colleague</h2>
  <div class="summary" role="alert" tabindex="-1">
    <h3>Two things need your attention</h3>
    <ul>
      <li><a href="#email">Enter an address like name@example.com</a></li>
      <li><a href="#role-reader">Choose what they may do</a></li>
    </ul>
  </div>
  <div class="field">
    <label for="email">Work e-mail</label>
    <p class="hint" id="email-hint">We send one invitation to this address.</p>
    <input id="email" name="email" type="email" autocomplete="off" aria-invalid="true" aria-describedby="email-hint email-error" value="ada@example" />
    <p class="error" id="email-error">Enter an address like name@example.com</p>
  </div>
  <fieldset aria-describedby="role-error">
    <legend>What may they do?</legend>
    <p class="error" id="role-error">Choose what they may do</p>
    <label class="choice"><input type="radio" name="role" id="role-reader" value="reader" /> Read reports</label>
    <label class="choice"><input type="radio" name="role" value="editor" /> Read and change reports</label>
  </fieldset>
  <div class="field">
    <label for="team">Team <span class="hint">(optional)</span></label>
    <input id="team" name="team" class="short" maxlength="40" />
  </div>
  <div class="actions">
    <button class="primary">Send invitation</button>
    <a href="#people">Cancel</a>
  </div>
</form>
<style>
  .form { display: grid; gap: var(--space-5); max-width: var(--content-narrow); }
  .field { display: grid; gap: var(--space-1); justify-items: start; }
  .form :is(p, ul, h3) { margin: 0; }
  .form label, .form legend { font-weight: var(--weight-medium); }
  .form fieldset { border: 0; padding: 0; margin: 0; display: grid; gap: var(--space-2); }
  .form .choice { font-weight: var(--weight-regular); display: flex; gap: var(--space-2); align-items: center; min-height: var(--touch-target); }
  .form input:not([type="radio"]) { box-sizing: border-box; font: inherit; width: 100%; min-height: var(--touch-target); padding: var(--space-2) var(--space-3); color: var(--color-text); background: var(--color-bg); border: var(--border-width) solid var(--color-text-muted); border-radius: var(--radius-sm); }
  .form .short { width: 16ch; } /* as wide as the answer */
  .form [aria-invalid="true"] { border-color: var(--color-danger); }
  .hint { color: var(--color-text-muted); font-weight: var(--weight-regular); }
  .error { color: var(--color-danger); }
  .error::before { content: "Error: "; font-weight: var(--weight-bold); } /* not by color alone */
  .summary { border-inline-start: var(--space-1) solid var(--color-danger); padding-inline-start: var(--space-4); }
  .summary a { color: var(--color-danger); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--space-4); align-items: center; }
  .primary { font: inherit; min-height: var(--touch-target); padding: 0 var(--space-5); color: var(--color-accent-contrast); background: var(--color-accent); border: 0; border-radius: var(--radius-sm); }
</style>
```
