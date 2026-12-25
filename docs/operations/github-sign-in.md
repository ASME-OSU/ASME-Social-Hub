# Sign in with GitHub

Officers click **Sign in with GitHub** in Settings, click **Authorize** on GitHub's page, and can save campaigns. GitHub asks again after someone signs out. Nobody creates, copies, or pastes a token. The token form stays under **Use a personal access token instead** as a backup.

## How it fits together

| Piece | Where it lives | What it does |
| --- | --- | --- |
| The button | `docs/sign-in.mjs`, `docs/sign-in-config.mjs` | Sends the officer to GitHub and keeps their access in their own browser |
| The GitHub app, **ASME Social Hub** | ASME-OSU organization → Settings → Developer settings → GitHub Apps | Says what sign-in allows: Contents and Actions, on this repository only |
| The helper, **ASME Social Hub Sign-In** | Google Apps Script, in the chapter's Google account | Holds the app's private key and completes the sign-in. Source: `integrations/sign-in-helper` |

GitHub finishes a sign-in only for a server that knows the app's private key, and a public page cannot keep one. The helper is that server. It stores no officer's access and never answers with the key.

An officer can do only what their own GitHub account already allows. Signing in gives nobody new access, so an account without write access is told to ask for an invitation.

Access lasts eight hours and renews by itself. With **Stay signed in on this browser** ticked, that continues for up to six months between visits. Unticked, it ends when the tab closes.

## Adding an officer

1. In GitHub, open the repository's **Settings → Collaborators and teams** and invite their account with **Write** access. They do not have to join the organization.
2. They accept the invitation, open the Social Hub, and sign in.

When someone leaves, remove them from the same page. Their sign-in stops being able to save immediately.

## First-time setup

You need the chapter's Google account and a GitHub account that is an **owner** of ASME-OSU. Being an admin of only this repository is not enough.

1. At script.google.com, in the chapter's account, create a project named **ASME Social Hub Sign-In**. Paste in `Code.gs`. Under Project Settings, show the manifest file, then paste in `appsscript.json`.
2. Choose **Deploy → New deployment → Web app**, run as the chapter's account, access **Anyone**. Authorize it. It asks only to connect to an external service, and `appsscript.json` limits that to GitHub.
3. Put the web app address (it ends in `/exec`) in `docs/sign-in-config.mjs` as `helperUrl`.
4. In the editor, run **startSetup**. In this project's folder, run `npm run setup:sign-in -- <key>` with the key it logs, within one hour. Open http://localhost:4397 in a browser signed in as the GitHub owner.
5. Click **Continue to GitHub**, then **Create GitHub App**. GitHub's one-time code goes to the helper, which trades it for the private key. Then click **Install**, choose **Only select repositories**, and pick **ASME-Social-Hub**.
6. Put the app's client ID, shown on its GitHub settings page, in `docs/sign-in-config.mjs` as `clientId`. Both values are public. Merge and let the site build.

The helper has the same setup page at its own address, with `?setup=<key>` added. Google shows “unable to open the file” there when the browser is signed in to more than one Google account, which is why the steps use the local page. Officers never open that address, so it does not affect signing in.

The button appears only on the pages listed in `returnPages`, because GitHub returns people only to addresses registered with the app. `http://localhost:4395/` is there so sign-in can be tested before a release. A save from the local page is a real save.

## Handoff

The organization owns the app and the chapter's Google account owns the helper, so nothing changes hands when officers do. Keep at least two owners in the organization, and make sure the next team can open the chapter's Google account.

## If something goes wrong

| What officers see | What to do |
| --- | --- |
| “can’t edit the Social Hub yet” | Invite that GitHub account with Write access, and check that they accepted |
| “helper could not be reached” | Open the web app address in a private window. It should say sign-in is set up. If Google asks for permission again, authorize the script from the editor |
| “not finished being set up” | The helper has no key. Do first-time setup from step 3 |
| Sign-in works but saving is refused | On GitHub, check that the app is still installed on ASME-Social-Hub and that no permission request is waiting |

To change the helper, edit it here, paste it into the project, then **Deploy → Manage deployments → Edit → New version**. A new deployment would change its address.

If the private key may have leaked, delete it on the app's GitHub page, run **resetSetup** in the script, delete the app, and set it up again. Officers sign in once more.
