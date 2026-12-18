---
name: blanket-run-architecture
description: Authoritative architecture, security rules, DynamoDB data model, and 8-phase implementation roadmap for Blanket Run – Winter Relief Coordination Platform. Always reference this before implementing any phase.
---

# Blanket Run – Master Architecture & Implementation Reference

## 1. Project Objective & Core Workflow

**Blanket Run** is an AI-powered winter-relief coordination platform (Winter Hacks – WeMakeDevs × Amazon/AWS) connecting three user roles:
1. **Donors**: Provide blankets, jackets, sweaters, and winter essentials.
2. **NGOs / Shelters**: Request winter essentials for people in need (with `PENDING_VERIFICATION` until approved).
3. **Volunteers**: Collect donations from donors and deliver them to NGOs.

**End-to-End Workflow:**
`Donor donation → NGO request → Matching engine → NGO approval → Delivery task creation → Volunteer assignment → Pickup → Delivery → NGO confirmation`

---

## 2. Roles, Permissions & Hybrid Assignment Rules

### Donor
- Register/log in, manage profile.
- Add donations (item type, quantity, condition, description, pickup location, images via S3).
- Track allocated, picked-up, and delivered quantities; receive status notifications.

### NGO / Shelter
- Register with organization info; **new NGO accounts start with `PENDING_VERIFICATION`** (never auto-verified).
- Create requests (item type, required quantity, urgency, delivery location).
- View suggested matches, approve/reject matches, track incoming deliveries, confirm receipt, view outstanding requirements.

### Volunteer (Hybrid Assignment Model)
- Register/log in with `city`, `transportAvailability` (`Bike | Car | Other | No vehicle`), and `availability` (`Weekdays | Weekends | Both`).
- **Hybrid workflow:**
  1. NGO approves a donation match → system creates a delivery task.
  2. System identifies eligible volunteers by location, transport, and availability.
  3. Eligible volunteers view the task (with **limited location info only**—no sensitive donor/shelter street addresses before assignment).
  4. Volunteer accepts task → backend runs a **DynamoDB conditional write** (`attribute_not_exists(volunteerId) AND #status = :open`) so only one volunteer can claim it.
  5. If unclaimed after a defined window, NGO coordinator can manually assign a volunteer.
  6. Full pickup/drop-off addresses are revealed **only to the assigned volunteer**.
  7. Volunteer updates status to `PICKED_UP`, delivers items, NGO confirms receipt → volunteer receives verified contribution credit.

---

## 3. Final Technology Stack & Security Requirements

- **Frontend:** React, Vite, JavaScript (no TypeScript), Tailwind CSS, `lucide-react`, `react-router-dom`.
- **Auth:** Amazon Cognito User Pools (Phase 1 uses an isolated `authAdapter` so Cognito swaps in cleanly later).
- **API & Compute:** Amazon API Gateway + Python AWS Lambda (`boto3`).
- **Database:** Amazon DynamoDB (no MongoDB/PostgreSQL/Firebase).
- **Storage & Hosting:** Amazon S3 (images via presigned URLs), AWS Amplify (frontend hosting).

**Non-Negotiable Security Rules:**
- Never expose AWS credentials or secrets in frontend code.
- Never store plaintext passwords (or real passwords in `localStorage`/`sessionStorage`).
- Never trust frontend-supplied role claims in production—verify Cognito JWTs and enforce roles + NGO verification status on the backend.
- Use DynamoDB conditional writes for inventory allocation and volunteer task claiming.
- Restrict sensitive donor/shelter addresses to assigned volunteers and authorized parties.

---

## 4. Proposed Folder Structures

### Frontend (`blanket-run/frontend/src/`)
```text
src/
├── api/                  # API Gateway fetch client & resource modules (Phase 2+)
├── auth/                 # Isolated authAdapter.js (Demo now -> Cognito later) & AuthContext.jsx
├── components/
│   ├── auth/             # AuthLayout.jsx, RoleSelector.jsx, FormField.jsx, LoginForm.jsx, SignupForm.jsx
│   ├── branding/         # MissionShowcase.jsx
│   ├── dashboard/        # DashboardLayout.jsx, Sidebar.jsx, Topbar.jsx, StatCard.jsx, PlaceholderPanel.jsx
│   └── ...               # Phase 2+ feature components (donations, requests, matches, deliveries)
├── data/                 # Clearly labelled demoData.js for Phase 1
├── pages/
│   ├── Login.jsx
│   ├── Signup.jsx
│   └── dashboards/       # DonorDashboard.jsx, NgoDashboard.jsx, VolunteerDashboard.jsx
├── utils/                # roles.js, formatters.js
├── App.jsx
└── index.css
```

### Backend (`blanket-run/backend/`)
```text
backend/
├── handlers/             # Lambda entrypoints: auth_profile.py, donations.py, requests.py, matches.py, deliveries.py, notifications.py, uploads.py
├── services/             # dynamo.py, matcher.py, cognito.py, s3_service.py, notifications.py
├── utils/                # http.py (CORS + JSON responses), auth_middleware.py (JWT/role checks), validators.py
├── tests/                # pytest unit & integration tests
└── requirements.txt
```

---

## 5. Authentication & Role-Management Design

### Phase 1: Isolated Demo Auth Adapter (`src/auth/authAdapter.js`)
- Exposes a clean interface: `login({ email, password, role, rememberMe })`, `signup(payload)`, `logout()`, `getSession()`.
- Supports all three roles (`donor`, `ngo`, `volunteer`), enforces validation, sets `status: 'PENDING_VERIFICATION'` for new NGOs, and routes users to `/dashboard/donor`, `/dashboard/ngo`, or `/dashboard/volunteer`.
- **Never** stores passwords in `localStorage`/`sessionStorage` (stores only non-sensitive demo session metadata: `userId`, `role`, `name`, `email`, `city`, `verificationStatus`, `isDemo: true`).
- Displays clear UI notice that demo auth is temporary and not production-secure.

### Production Migration Path: Amazon Cognito User Pools
- Cognito User Pools handle signup, email verification, password hashing, and JWT issuance (ID + Access tokens).
- User role (`donor | ngo | volunteer`) and `verificationStatus` (`PENDING_VERIFICATION | VERIFIED`) are stored in **DynamoDB `Users` table** (and/or Cognito custom attributes/groups managed only by admin Lambdas).
- API Gateway JWT Authorizer validates Cognito tokens; Lambda `auth_middleware.py` reads `sub` from verified claims and looks up authoritative role + verification status from DynamoDB.

---

## 6. Logical DynamoDB Data Model (Access-Pattern Driven)

Instead of 6 separate tables, consolidate into **4 core tables** to balance query simplicity with minimal operational overhead:

1. **`BlanketRun_Users`** (Users & Profiles)
   - **PK:** `userId` (Cognito `sub` in prod)
   - **GSI1 (`email-index`):** PK `email`
   - **GSI2 (`role-status-index`):** PK `role`, SK `verificationStatus#createdAt` (admin lookup of `PENDING_VERIFICATION` NGOs)
   - **Phase 1+ Attributes:** `userId`, `role`, `name`, `email`, `phone`, `city`, `verificationStatus`, `createdAt`; Donor: `pickupAddress`; NGO: `orgName`, `contactPerson`, `orgAddress`, `orgRegId`; Volunteer: `transportAvailability`, `availability`, `completedDeliveriesCount`.

2. **`BlanketRun_SupplyDemand`** (Consolidated **Donations** & **NGO Requests** — or kept as 2 tables if preferred, here unified by `entityType`)
   - **PK:** `itemId` (`DON#<uuid>` or `REQ#<uuid>`)
   - **GSI1 (`owner-index`):** PK `ownerId`, SK `createdAt` (Donor's donations / NGO's requests)
   - **GSI2 (`city-type-status-index`):** PK `city#itemType`, SK `status#urgencyScore#createdAt` (Matching engine queries available supply & open demand in the same city & item type)
   - **Attributes:** `entityType` (`DONATION | REQUEST`), `ownerId`, `itemType`, `quantityTotal`, `quantityAllocated`, `quantityDelivered`, `condition`, `urgency`, `urgencyScore`, `city`, `exactAddress` (redacted before assignment), `imageKeys`, `status`, `createdAt`.

3. **`BlanketRun_Fulfillment`** (Consolidated **Matches** & **Deliveries**)
   - **PK:** `taskId` (`TASK#<uuid>`)
   - **GSI1 (`ngo-status-index`):** PK `ngoId`, SK `status#createdAt` (NGO match approvals & incoming deliveries)
   - **GSI2 (`city-status-index`):** PK `city#status`, SK `createdAt` (Eligible volunteer discovery for `OPEN_FOR_VOLUNTEER` tasks)
   - **GSI3 (`volunteer-index`):** PK `volunteerId`, SK `status#updatedAt` (Volunteer's active & historical assignments)
   - **Attributes:** `donationId`, `requestId`, `donorId`, `ngoId`, `volunteerId` (absent until claimed), `city`, `itemType`, `quantity`, `requiredTransport`, `pickupArea` / `dropoffArea` (public), `pickupAddress` / `dropoffAddress` (revealed only after assignment), `status` (`SUGGESTED | NGO_APPROVED | OPEN_FOR_VOLUNTEER | ASSIGNED | PICKED_UP | DELIVERED | CONFIRMED | REJECTED`), `matchScore`, `createdAt`, `updatedAt`.

4. **`BlanketRun_Notifications`**
   - **PK:** `userId`
   - **SK:** `createdAt#notificationId`
   - **Attributes:** `type`, `title`, `message`, `relatedTaskId`, `isRead`, `ttl` (auto-expire old notifications).

---

## 7. Complete 8-Phase Implementation Roadmap

### Phase 1 – Authentication & Role-Based Demo Dashboards (CURRENT TARGET)
- **Features:** Split-screen Login/Signup UI, dynamic 3-role signup forms, isolated `authAdapter`, protected route wrapper, 3 role-based demo dashboards with shared `DashboardLayout` (sidebar, topbar, profile, notification bell, overview stats, clearly labelled demo data, and placeholder sections for future phases).
- **Frontend:** `src/auth/*`, `src/components/dashboard/*`, `src/data/demoData.js`, `src/pages/dashboards/{Donor,Ngo,Volunteer}Dashboard.jsx`.
- **Backend / DynamoDB:** None yet (planning only).
- **Dependencies:** Existing Vite + Tailwind + `lucide-react` + `react-router-dom` setup.
- **Test Cases:** Role switching across Login/Signup; dynamic fields per role; email/phone/password validation; NGO `PENDING_VERIFICATION` badge; login routing to correct dashboard; logout clears session and redirects to `/login`; responsive sidebar/topbar.
- **Completion Criteria:** Clean `npm run lint` & `npm run build`, all 3 demo dashboards accessible via demo auth, zero passwords stored in browser storage, demo data clearly labelled.

### Phase 2 – Donor Donation Management
- **Features:** Create/edit/cancel donations, S3 presigned image upload, view donation list with allocated/picked-up/delivered quantities.
- **Frontend:** `AddDonationModal/Page`, `MyDonationsTable`, `ImageUploader`, `api/donations.js`.
- **Backend:** `POST /donations`, `GET /donations`, `PATCH /donations/{id}`, `POST /uploads/presign` (`handlers/donations.py`, `handlers/uploads.py`).
- **DynamoDB:** `BlanketRun_SupplyDemand` (`DON#...`) + `owner-index` GSI.
- **Dependencies:** Phase 1 + deployed API Gateway/Lambda/DynamoDB/S3.
- **Test Cases:** Create donation with photo, list donor-only donations, reject invalid quantities, verify S3 presigned upload.
- **Completion Criteria:** Donors can persist, view, and manage real donations in DynamoDB with S3 images.

### Phase 3 – NGO Request Management
- **Features:** NGO verification gate (`PENDING_VERIFICATION` blocks request creation until approved), create/manage requests with urgency levels, view outstanding quantities.
- **Frontend:** `CreateRequestForm`, `MyRequestsList`, `VerificationBanner`, `api/requests.js`.
- **Backend:** `POST /requests`, `GET /requests`, `PATCH /requests/{id}`, `POST /admin/ngos/{id}/verify` (`handlers/requests.py`).
- **DynamoDB:** `BlanketRun_SupplyDemand` (`REQ#...`).
- **Dependencies:** Phase 1–2.
- **Test Cases:** Unverified NGO blocked from creating requests (403); verified NGO creates `CRITICAL` request; outstanding quantity calculated accurately.
- **Completion Criteria:** Verified NGOs can create and track requests; unverified NGOs are safely gated.

### Phase 4 – Donation Matching Engine & NGO Approval
- **Features:** Python matching engine pairing available donations with open requests by city, itemType, urgency, and quantity; NGOs approve or reject suggested matches; conditional inventory allocation.
- **Frontend:** `MatchSuggestionsPanel`, `MatchDetailCard`, `api/matches.js`.
- **Backend:** `POST /matches/run`, `GET /matches`, `POST /matches/{taskId}/approve`, `POST /matches/{taskId}/reject` (`services/matcher.py`, `handlers/matches.py`).
- **DynamoDB:** Conditional update on `BlanketRun_SupplyDemand` (`quantityAllocated`) + `BlanketRun_Fulfillment` (`SUGGESTED` → `OPEN_FOR_VOLUNTEER`).
- **Dependencies:** Phase 2 & 3.
- **Test Cases:** Matching prioritizes `CRITICAL` same-city requests; concurrent approval cannot over-allocate donation quantity; rejection frees inventory.
- **Completion Criteria:** End-to-end match generation and atomic NGO approval/rejection working in DynamoDB.

### Phase 5 – Volunteer Dashboard & Hybrid Assignment
- **Features:** Eligible volunteer discovery (city, transport, availability), redacted pre-assignment location view, atomic task claiming, NGO manual assignment fallback, controlled cancellation.
- **Frontend:** `AvailableTasksList`, `MyAssignmentsList`, `ManualAssignModal` (NGO), `api/deliveries.js`.
- **Backend:** `GET /deliveries/available`, `POST /deliveries/{taskId}/accept`, `POST /deliveries/{taskId}/assign`, `POST /deliveries/{taskId}/cancel` (`handlers/deliveries.py`).
- **DynamoDB:** `BlanketRun_Fulfillment` conditional write (`attribute_not_exists(volunteerId) AND #status = :open`).
- **Dependencies:** Phase 4.
- **Test Cases:** Two simultaneous accept requests—only one succeeds (409 Conflict for second); pre-assignment response hides exact street address; assigned volunteer sees full addresses.
- **Completion Criteria:** Race-free volunteer claiming, address privacy enforced, NGO manual fallback functional.

### Phase 6 – Delivery Status Tracking & NGO Confirmation
- **Features:** Volunteer updates `ASSIGNED → PICKED_UP → DELIVERED`; NGO confirms receipt (`CONFIRMED`); cascading updates to donation & request `quantityDelivered`.
- **Frontend:** `DeliveryTrackerStepper`, `ConfirmReceiptButton` (NGO), Donor delivery tracking view.
- **Backend:** `PATCH /deliveries/{taskId}/status`, `POST /deliveries/{taskId}/confirm`.
- **DynamoDB:** Transactional/conditional updates across `BlanketRun_Fulfillment` and `BlanketRun_SupplyDemand`.
- **Dependencies:** Phase 5.
- **Test Cases:** Invalid status transitions rejected; NGO confirmation marks request `FULFILLED` when `quantityDelivered >= quantityTotal`.
- **Completion Criteria:** Full lifecycle from pickup to NGO receipt confirmation reflected across all 3 dashboards.

### Phase 7 – Notifications, Impact Dashboard & Volunteer Achievements
- **Features:** In-app notification center (status changes, match alerts, pickup/delivery updates), platform impact metrics, verified volunteer contribution credits/badges.
- **Frontend:** `NotificationBellDrawer`, `ImpactAnalyticsSection`, `VolunteerAchievements`.
- **Backend:** `GET /notifications`, `PATCH /notifications/{id}/read`, `GET /stats/impact` (`handlers/notifications.py`).
- **DynamoDB:** `BlanketRun_Notifications` + aggregated counts.
- **Dependencies:** Phase 6.
- **Test Cases:** Notifications generated on match approval, task claim, and receipt confirmation; volunteer credit increments only on `CONFIRMED` deliveries.
- **Completion Criteria:** Real-time notification feed and verified impact/credit tracking live.

### Phase 8 – Testing, Integration, Security Review & AWS Deployment
- **Features:** Swap `authAdapter` to Amazon Cognito User Pools, full API JWT authorization audit, backend `pytest` suite, frontend E2E walkthrough, AWS SAM backend deployment + AWS Amplify frontend deployment.
- **Dependencies:** Phases 1–7.
- **Test Cases:** Unauthenticated/forged-role API calls return 401/403; S3 bucket blocks public write; CORS verified on Amplify origin.
- **Completion Criteria:** Production-deployed Amplify + API Gateway + Lambda + DynamoDB + Cognito + S3 stack verified end-to-end.

---

## 8. Phase 1 Acceptance Criteria & Execution Rules

- **Scope:** Phase 1 ONLY (`Login`, `Signup`, `authAdapter`, and 3 demo dashboards).
- **Acceptance Criteria:**
  1. Split-screen `Login` and `Signup` pages preserve selected role (`donor | ngo | volunteer`) when switching modes.
  2. Signup dynamically renders role-specific fields; new NGO accounts show `PENDING_VERIFICATION` status.
  3. Demo `authAdapter` validates inputs, simulates login/signup/logout without storing passwords in `localStorage`/`sessionStorage`, and routes to the matching dashboard.
  4. All 3 dashboards share a responsive `DashboardLayout` (sidebar, topbar, profile, notification icon) and include all required overview stats, clearly labelled demo data, and placeholder panels for Phase 2–7 features.
  5. `npm run lint` (0 errors) and `npm run build` pass cleanly.
