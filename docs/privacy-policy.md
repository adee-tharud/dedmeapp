# PearTap Privacy Policy

**Effective date:** {{EFFECTIVE_DATE}}

<!--
Publication review. Replace all {{FIELDS}} with verified details before going live.
Confirm the legal operator, launch markets, minimum age, privacy inbox, external deletion URL, production providers, processing locations, legal grounds, and retention periods. Verify the backup plan, operational log settings, email plans, analytics and advertising settings, and handling of independently entered caregiver details after account deletion. Review the basis for processing health-related text and data about people without accounts. Verify the signup disclosures, privacy links in invitations, deletion flow, and store disclosures against the released app. Remove this note when publishing.
-->

PearTap helps people check in, connect with trusted caregivers, and arrange for private messages to be delivered if the conditions in their safety plan are met. This policy covers the PearTap app and its related services. It also covers people whose details are provided to PearTap by someone else, including invited caregivers and message recipients.

## 1. Who operates PearTap

{{OPERATOR_LEGAL_NAME}} operates PearTap and is responsible for the personal data described here. Our contact address is {{OPERATOR_CONTACT_ADDRESS}}. For privacy questions or requests, email {{PRIVACY_EMAIL}}.

## 2. Information we collect and why

| Information | Where it comes from and how we use it |
| --- | --- |
| **Account and sign-in details** | You provide your email address, display name, and password to create an account. Our authentication service handles credentials, verification, and account recovery. We use an account identifier, verification and session information, and setup status to manage accounts and protect access. |
| **Check-ins and safety settings** | We record when you check in and the reminder schedule and grace period you set. We use your device’s time zone to schedule reminders. We use check-in and escalation records to run your safety plan and show relevant activity in the app. |
| **Caregiver details** | A member can enter a caregiver’s name, email address and, where provided, phone number and relationship. We use this information to send invitations and reminders, verify and link the intended account, and send welfare-check requests to connected caregivers. We record invite status and caregiver responses so the app can decide what happens next. |
| **Secret messages and recipient details** | If you use this feature, we process your message, the recipient’s name and email address, any other contact details you provide, and delivery settings and status. We use them to save the message and deliver it to the recipient you select when the delivery conditions are met. |
| **Notifications, technical records, and support** | If you enable push notifications, we use a device notification token and platform information to deliver them. Service and delivery records may include identifiers, timestamps, errors, and delivery status. If you contact us, we use the information you provide to respond. These records also help us operate the service, troubleshoot failures, and prevent abuse. |
| **Mobile crash diagnostics** | Builds with crash reporting enabled send technical details such as app version, device model, operating system, and stack traces to help us find and fix crashes and unexpected app errors. |

A welfare-check response or the content of a message can contain sensitive information, including information about someone’s health or circumstances. Share only the information you need for that purpose and that you are authorized to provide. If a PearTap user provided your details, you can contact us even if you have never created an account. We may ask for enough information to identify the invitation, message, or record and verify your request.

### Our grounds for processing

Where applicable law requires a legal basis, we rely on {{APPROVED_LAWFUL_BASES}}. This includes the grounds that apply to providing the service to members and caregivers, handling information about invitees and recipients whose details come from a member, protecting the service, and processing any sensitive information. Where we rely on consent, you may withdraw it using the relevant setting or by emailing {{PRIVACY_EMAIL}}.

### How check-ins and responses affect delivery

PearTap uses your saved schedule, check-in history, connected caregivers’ responses, and the delivery option you select to run an automated safety plan. A missed check-in can trigger reminders and welfare-check requests. An active message can become eligible if a caregiver reports an emergency or the response window ends without the required confirmations that you are safe. Your selected delay and the remaining safety checks still apply.

## 3. Who receives information

- **People you choose.** Invited caregivers receive an invitation and may receive reminders. Once connected, a caregiver can see information relevant to the role, such as your display name and recent check-in status, and receive requests to check on you. PearTap sends secret messages to the email addresses you designate for each message, which can include a caregiver if you choose them as a recipient.
- **Service providers.** Supabase hosts our application database and provides account authentication and backend services. Expo Push routes notifications through Apple Push Notification service on iOS and Firebase Cloud Messaging on Android. Resend handles email delivery, including caregiver invitations and reminders, welfare-check emails, password reset codes, and secret messages. Each provider receives the information needed for its service. [Supabase data processing addendum](https://supabase.com/legal/customer-resources/data-processing-addendum) · [Expo Push documentation](https://docs.expo.dev/push-notifications/faq/) · [Resend data processing addendum](https://resend.com/legal/dpa)
- **Crash reporting.** Sentry processes crash diagnostics from mobile builds with reporting enabled. [Sentry data processing addendum](https://sentry.io/legal/dpa/)
- **Legal and safety requests.** We may disclose information when required by law or a valid legal order, or when applicable law allows disclosure to address a serious safety or security issue. We limit the disclosure to information relevant to the request or issue.

### How secret messages are protected

The app encrypts the message body on your device before uploading it. Recipient contact details and delivery settings are stored separately as information the service needs to schedule and send the message. When delivery is due and the safety checks permit it, the backend uses a server-held key to decrypt the message and pass the readable text to Resend for delivery. The recipient receives a readable email. The email provider and the recipient’s mail service may retain copies according to their own policies and settings. [Resend data handling](https://resend.com/security/gdpr)

### International processing

Our primary database and its backups are hosted in {{SUPABASE_HOSTING_REGION}}. Resend says it stores email content and delivery records in the United States. Push notifications and delivery to an email address may also involve processing in other countries. The safeguards we use when applicable law restricts a transfer are {{INTERNATIONAL_TRANSFER_SAFEGUARDS}}. You can ask us for information about those safeguards. [Supabase data residency](https://supabase.com/legal/privacy-resources/data-residency-and-transfers-faq) · [Resend data handling](https://resend.com/security/gdpr)

## 4. Retention and account deletion

- **Account and safety-plan records.** We keep account, check-in, caregiver, and welfare-check records as needed to operate the account and maintain its safety history. A sent invitation code is generally valid for 72 hours. The contact entry can remain in the member’s account after the code expires, for example so the member can send a new invitation or remove the entry.
- **Saved messages.** Drafts, active messages, and their delivery records are kept with your account so you can manage them and see their status. You can remove messages that the app allows you to delete. An email already being sent may reach its recipient after you request deletion. Recipients may keep or forward emails they have received.
- **Backups, logs, and provider records.** Database backups expire according to {{BACKUP_RETENTION_PERIOD}}. Security and operational records are kept for {{SECURITY_AND_OPERATIONAL_LOG_RETENTION}}. Our email provider’s retention period for email content and delivery logs is {{EMAIL_CONTENT_AND_LOG_RETENTION}}. Where a specific legal obligation, dispute, or security investigation requires longer retention, we keep the information relevant to that purpose for the necessary period.

To delete your account, open **Settings → Delete account** in the app and confirm with your password. You can also start a deletion request at {{ACCOUNT_DELETION_URL}}. When deletion is completed, we close your account, remove the records owned by it from the live service, and end its caregiver links. A separate member’s account can still contain contact details they provided themselves or records of their past welfare checks. You can ask us to review information about you that remains in those records. Backup and provider records follow the periods above.

## 5. Your choices and privacy requests

You can manage your reminder settings, cancel a pending invite, or remove a connected caregiver in the app. You can turn off push notifications in your device settings. Turning them off stops app push notifications on that device, and email sent as part of a safety plan may still be delivered. If you receive an unwanted caregiver invitation or wish to raise a concern about a message addressed to you, email {{PRIVACY_EMAIL}} from the address that received it if you can.

Depending on the law that applies to you, you may have rights to access or correct your information, request deletion, object to or restrict certain processing, obtain a copy of information, or withdraw consent where we rely on it. Send your request to {{PRIVACY_EMAIL}}. We may verify that the request is yours and may need to protect other people’s information when responding. You may also have the right to complain to your local data protection authority.

## 6. Security and age eligibility

We use safeguards that include encrypted connections, account verification, and controls on access to account records. The app keeps session information, message encryption keys, and certain preferences or recent activity on your device, using protected device storage for sensitive values. Information displayed in a notification or delivered by email can be visible to anyone with access to that device or inbox. Keep your account and devices secure when using PearTap.

You must be at least {{MINIMUM_AGE}} to create an account. If you believe someone below that age has provided personal information to PearTap, contact {{PRIVACY_EMAIL}} so we can review it and take appropriate action.

## 7. Changes and contact

We will post the updated Privacy Policy and its effective date when our practices change. We will provide further notice and seek consent where required by applicable law. For general privacy questions and requests from members, caregivers, invitees, or message recipients, email {{PRIVACY_EMAIL}}.
