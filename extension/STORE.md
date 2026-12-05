# Store listing: Send to Fitcheck

Everything the Chrome Web Store and Firefox Add-ons forms ask for, ready to paste. Upload the zips from `bun run ext:build --zip` (Chrome) and `bun run ext:build --firefox --zip` (Firefox).

## Name

Fitcheck: send job posts

## Summary (132 characters max)

Send the job post you're reading to Fitcheck, and see your fit on jobs you've already checked. Reads a page only when you click.

## Category

Chrome: Workflow & Planning. Firefox: Other.

## Description

Fitcheck checks a job post against your CV and your GitHub code, requirement by requirement, and tells you whether to apply, apply with a plan, or skip.

This extension gets the job into Fitcheck from any job site, including the ones Fitcheck can't read from a link.

• Click the Fitcheck icon (or press Alt+Shift+F) on a job post. The extension finds the job description, not the menus or the "related jobs" sidebar, and shows you what it found.
• Press Send to Fitcheck. Fitcheck opens with the job filled in, ready to check.
• Want only part of a page? Select it and right-click "Send selection to Fitcheck".
• On a job you've already checked, the extension shows your score and verdict instead, and opens the full report.

Private by design:
• It can't see any page until you click it. No background reading of your tabs.
• The job's text leaves the page only when you press Send.
• To find jobs you've saved, it sends Fitcheck a fingerprint (a SHA-256 hash) of the page's link, never the link itself.
• No account, storage or tracking of its own. It can only reach Fitcheck's own site.

You need a free Fitcheck account (sign in with GitHub or Google) to check jobs.

## Single purpose (Chrome)

Send the job post on the current page to Fitcheck, and show the user's saved result for that job.

## Permission justifications (Chrome)

- **activeTab**: to read the job post on the tab the user is on, only after they click the extension, its shortcut or its right-click menu item.
- **scripting**: to run a one-time function in that tab that finds the job description's text. No content scripts run on any site otherwise.
- **contextMenus**: adds "Send selection to Fitcheck" when the user right-clicks selected text.
- **Host permission (https://fitcheck-psi-three.vercel.app/\*)**: to ask Fitcheck, with the user's existing Fitcheck sign-in, whether the job on the current page is one they've saved. This is Fitcheck's own site; the extension asks for no access to any other site.
- **Remote code**: No. All code is in the package.

## Data usage (Chrome privacy practices)

Collected:

- **Website content**: the job post's text, title and link, only when the user presses Send to Fitcheck. Used only to add the job to their Fitcheck account.
- **Web history**: a SHA-256 fingerprint of the current page's link when the popup opens, to look up the user's saved job. Not stored.

Not collected: personally identifiable information, health, financial, authentication information, personal communications, location, user activity.

Certify all three:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Privacy policy URL

https://fitcheck-psi-three.vercel.app/privacy

## Firefox notes for reviewers

- Built from source with `bun run ext:build --firefox` (bundled with Bun, not minified). Source: `extension/src` and `lib/page-reader.ts`, `lib/job-url.ts`.
- Data collection declared in the manifest: `websiteContent` (the job text, sent when the user presses Send) and `browsingActivity` (the link fingerprint used to find saved jobs).

## Images

- Icon: `extension/icons/128.png`
- Screenshots (1280×800): `extension/store/store-1-send.png`, `store-2-saved.png`, `store-3-privacy.png`
- Small promo tile (440×280): `extension/store/promo-small-440x280.png`
