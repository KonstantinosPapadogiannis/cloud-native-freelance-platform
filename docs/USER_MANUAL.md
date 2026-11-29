# User guide

ErgoHub has three roles: client, freelancer and administrator. The interface is in Greek. To run the platform yourself, follow the [getting started](../README.md#getting-started) steps; there is no public deployment at the moment.

## Accounts

1. Choose registration, enter a username, e-mail address and password, and select client or freelancer. Or continue with Google, GitHub or Microsoft and choose only the username and the role.
2. Sign in. Until an administrator approves the account, you see a waiting page.
3. Once approved, you reach the dashboard for your role.

Anyone can browse freelancers and open projects without an account.

### Ways to sign in

One account can have several methods.

- **Password.** Your username and a password you choose.
- **Google, GitHub or Microsoft.** The provider confirms who you are. Offered only where the installation has configured it. If you already have an account with the same e-mail address, sign in to it and add the provider from the account security page. Administrators cannot use an external account.
- **Passkey.** A key kept by your computer, phone or security key, unlocked with your fingerprint, face or PIN. Add one from the account security page, then sign in without typing a username or password.

### Account security

The account security page (**Ασφάλεια** in the menu) lists your methods.

- A password is set or changed through a link sent to your e-mail address.
- You can add and remove external accounts and passkeys, and rename passkeys. Adding or removing one may ask you to sign in again first, and you receive an e-mail about the change.
- The last remaining method cannot be removed. Removing one ends the other sessions that were opened with it.

### Automatic sign-out

After 30 minutes without activity (unless the installation sets another limit) you are signed out, with a warning beforehand. No session lasts longer than 24 hours. The help page at `/help/sign-in` explains all of this in Greek.

### Recovering access

- **Forgotten password.** Request a link from the sign-in page. It works once, for 30 minutes, only the newest one counts and at most three are sent per hour. Setting a new password ends every open session.
- **No password yet.** The same link sets your first password.
- **Lost passkey device.** Sign in with your password or provider, or request a password link, then remove the passkey.
- **Unconfirmed e-mail address.** If the account never had a password and its address was not confirmed, setting the first password by e-mail removes its external accounts and passkeys.

## Clients

1. Publish a project with a title, description, budget, deadline and optionally a cover image. An administrator reviews it before it becomes visible.
2. If a project is rejected, read the reason, correct it and submit it again.
3. Open the applications page to read cover letters and CVs, talk to applicants and accept or reject them. Accepting an applicant starts the project.
4. When the work is delivered, mark the project as completed and review the freelancer.
5. Keep your profile up to date.

## Freelancers

1. Complete your profile: description, skills, hourly rate and portfolio.
2. Search the open projects and apply with a cover letter and your CV.
3. Follow the status of each application and reply to messages from clients.
4. See active and finished work on the work page, and review the client when a project is completed.

## Administrators

- Approve or revoke user accounts.
- Approve or reject projects, giving a reason.
- Handle reports. A report about a conversation gives temporary access to that conversation.
- Follow platform statistics on the dashboard.

The first administrator is created directly in the database, as described in the [main README](../README.md#4-create-the-first-administrator).

## Messages, notifications and the assistant

Messages arrive in real time and show when they have been read. Notifications cover events such as new applications and decisions. If the assistant is enabled, it answers questions about your data and prepares actions; nothing is changed until you confirm the card it shows.
