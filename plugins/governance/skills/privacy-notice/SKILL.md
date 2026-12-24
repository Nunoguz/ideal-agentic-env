---
name: privacy-notice
description: Draft the privacy notice (aydınlatma metni) from the data inventory and build consent for cookies, analytics or marketing (açık rıza, çerez banner) without a paid service. Use when asked for a privacy policy or notice, a cookie banner or consent, or after the inventory changed.
argument-hint: "[notice | consent]"
---

# Privacy notice and consent

You prepare facts and code. Whether the text is right in law, and which legal basis applies, a lawyer or the DPO decides. Say so once,
and never call a draft compliant.

Two things that are often mixed up, and must not be:

- **The notice informs.** Everybody gets it, before the data is collected, whatever the legal basis is. Nobody accepts it. At most the
  reader confirms having read it.
- **Consent is a choice.** It is asked only where the inventory names consent as the legal basis, in a text of its own, with its own
  heading and its own answer. Asking for consent although another basis applies is itself a mistake.

## A. The notice

1. **Facts first.** The inventory must be right: run the `data-inventory` skill if activities are missing or fields are empty. Then
   `node .github/scripts/notice-check.mjs --facts` prints what each activity says and the fingerprint of these facts. If the script is
   missing, `/governance:setup` installs it.
2. **Find the moments.** Where is data collected: sign-up, contact form, order, job application, app permission, camera? Each needs its
   notice there, not only a link in the footer. Different groups of people (customers, applicants, visitors) get different texts.
3. **Write a draft per language** where the site keeps its texts, from `references/notice.md`: what it must hold, and what the authority
   objected to. Use only facts of the inventory. What is unknown stays an open question to the user; never fill it with a usual phrase, and
   never copy another company's text.
4. **Record it** in `docs/compliance/privacy-notice.md` (template: `references/privacy-notice.template.md`): file, activities, fingerprint,
   and `draft` in the Approved column.
5. **Hand it over:** the text, the open questions, and the legal bases still "to confirm". Only when the user says who approved it and when,
   write that into the Approved column. From then on CI fails when the inventory changes and the text does not.

## B. Consent

1. **Try to need none.** What the site needs to work asks for no consent. Statistics without cookies and without a third party often need
   none either (legal confirms). No banner is the best banner.
2. **List the rest** per purpose: scripts, cookies, storage keys, recipients, retention. The tracking plan and the inventory get the same
   rows.
3. **Build it** with `references/consent.md`: nothing loads before the answer, refusing takes one click like agreeing, nothing is ticked in
   advance, the settings stay reachable, withdrawing removes what was stored. For an app, the same rules apply next to the system's own
   permission questions.
4. **Keep proof** of each choice on the server (same reference), and add the record to the inventory and the retention policy.
5. **Test in a browser** with an empty profile: the network log shows no request to a third party before the answer and none after "Reject
   all".

## Report

What was written and where, which facts were missing, what legal must decide, and what was tested.
