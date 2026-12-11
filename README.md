# ResourceHub

ResourceHub is a campus marketplace for PSG College of Technology students. Students can list items, request purchases, and manage their listings and orders. Administrators have a separate dashboard for marketplace operations.

## Run locally

Requirements: Node.js, a Firebase project for student accounts and marketplace data, and a Cloudinary unsigned upload preset for product images. Firebase Authentication sends password reset emails directly; profile phone verification is an optional Cloud Functions feature.

1. Install packages:

   ```sh
   npm install
   ```

2. Copy `.env.example` to `.env` and fill in the five Firebase web-app values and the Cloudinary values below. `VITE_MERCHANT_UPI_ID` is an optional public UPI destination used by the demo payment screen when a seller has not supplied one:

   ```dotenv
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_MESSAGING_SENDER_ID=
   VITE_FIREBASE_APP_ID=
   VITE_MERCHANT_UPI_ID=
   VITE_CLOUDINARY_CLOUD_NAME=
   VITE_CLOUDINARY_UPLOAD_PRESET=
   ```

3. In Firebase, enable Email/Password Authentication and create a Firestore database. Deploy `firestore.rules` for transaction, role, and report permissions. Configure the password reset email and action URL as described below. For images, open the Cloudinary Console, copy the cloud name from the dashboard, then go to **Settings → Upload → Upload presets → Add upload preset**. Set **Signing Mode** to **Unsigned**, restrict allowed formats to JPG/PNG/WEBP and the file size to 5 MB, save the preset, and put its exact name in `VITE_CLOUDINARY_UPLOAD_PRESET`. Put the dashboard cloud name in `VITE_CLOUDINARY_CLOUD_NAME`, then restart Vite. Never put the Cloudinary API secret in `.env` or frontend code. Without both values, image publishing displays “Image upload is not configured. Please contact the administrator.”
4. Start the development server:

   ```sh
   npm run dev
   ```

Open the local URL printed by Vite. Do not commit `.env` or put private credentials in client-side environment variables. The Firebase web app config is used by the browser; secure access with Firebase Rules.

## Deploy the web app

1. Install the Firebase CLI and sign in with an account that can deploy to the Firebase project:

   ```sh
   npm install -g firebase-tools
   firebase login
   ```

2. Set the production Firebase web-app and Cloudinary values in a local `.env` file. Do not commit `.env`; Vite embeds `VITE_` values in the public client bundle, so only use browser-safe Firebase configuration and an unsigned, restricted Cloudinary upload preset.
3. Build and deploy Hosting from the project root:

   ```sh
   npm run build
   firebase deploy --only hosting --project YOUR_FIREBASE_PROJECT_ID
   ```

   The Firebase Hosting configuration serves the `dist` build. Firebase prints the public URL after deployment. Configure that domain in Firebase Authentication's authorized domains if it is not already listed.
4. Deploy Firestore rules and Cloud Functions separately with `npm run deploy:functions` when deploying backend marketplace operations or profile phone verification. Email password recovery uses Firebase Authentication directly and does not require Cloud Functions or an SMS provider. If legacy custom password-reset functions are already deployed, confirm their removal when the Firebase CLI prompts during deployment; profile phone-verification functions remain.

## Password reset setup

Password recovery uses Firebase Authentication's password-reset email and action code. Users set a new password in the application's reset page; no phone number or OTP is part of this flow.

1. In **Firebase Console → Authentication → Sign-in method**, enable **Email/Password**. Under **Authentication → Settings → Authorized domains**, add the production domain serving the app and any development host you use.
2. Under **Authentication → Templates → Password reset**, configure the action URL to the application's HTTPS origin (for example, `https://your-app.web.app/`). The app receives Firebase's `mode` and `oobCode` parameters at this handler and routes them to its HashRouter reset page. The reset request also uses `/#/reset-password` as its continue URL, so ensure the application's domain is authorized.
3. Enable Firebase's email-enumeration protection in Authentication settings when available. The UI also uses a generic success message for existing and non-existing accounts.

Profile phone verification is separate from password recovery. It continues to use the configured Cloud Functions and Twilio Verify integration; users do not need a verified phone to reset their password.

## Student guide

1. Choose **Create account** and register with an `@psgtech.ac.in` email address, a valid Indian phone number, your register number, and a password of at least six characters.
2. Open the verification email and verify the account. Verified email is required to use protected buying and selling pages.
3. Browse resources. To sell, open **Sell an Item**, enter the title, description, category, price, condition, quantity, and payment options, then publish. Product images upload to Cloudinary and only their secure URLs are stored in Firestore. UPI may use the seller's ID or configured merchant ID.
4. To buy, open a resource and select **Buy Now**. Checkout creates a purchase request. The seller must accept it before an order is created and stock is reserved.
5. For UPI orders, use **Pay now** in your dashboard to open the clearly labeled demo payment page. Opening a UPI app does not verify a bank payment. Selecting a demo outcome writes a payment record; a successful demo advances the order, and the seller marks handover complete.
6. Completed orders can be reviewed or returned from the dashboard. **Report** on a resource or **Report transaction** on an order creates a complaint that can be tracked in your dashboard.

## Admin guide

### Set up an administrator

There is no public administrator sign-up. With Firebase configured:

1. Create the administrator account in Firebase Authentication using Email/Password and verify its email.
2. In Firestore, create `users/{AUTH_UID}` using that account's exact Authentication UID. Add at least these fields:

   ```json
   {
     "email": "admin@example.com",
     "fullName": "ResourceHub Admin",
     "name": "ResourceHub Admin",
     "role": "admin"
   }
   ```

3. From the public site, choose **Login**, then **Admin Login**, and sign in with that Firebase account. The admin pages are available at `/#/admin/dashboard` after login.

The dashboard provides an overview; **Students** supports searching profiles and blocking/unblocking accounts; **Products** and **Orders** support search and detail views; **Returns** and **Complaints** expose submitted workflows for admin review; **Sales** shows order totals; and **Settings** displays marketplace status. Orders use persistent `RH-YYYY-N` display numbers while retaining their Firestore document IDs internally. Opening Orders backfills display numbers on legacy records. These pages require a working Firebase configuration and matching Firestore permissions.

## Payment and security notes

- UPI uses a project/demo result flow. It does not contact a payment gateway or verify a bank transfer. Do not describe demo success as real payment verification.
- Before deploying publicly, review Firestore rules and make administrator role assignment server-controlled. Do not rely on client-side role checks as the security boundary.
- Profile phone-verification OTPs are sent and verified by Twilio Verify. Keep Twilio credentials in Firebase Functions secrets; password reset emails are sent by Firebase Authentication.
- Do not share passwords, UPI PINs, or banking credentials with buyers, sellers, or support.
