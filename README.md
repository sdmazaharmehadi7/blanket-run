<div align="center">

<img src="./docs/assets/blanket-run-winter-banner.gif" alt="Blanket Run — Winter Relief Network Animated Snow Banner" width="100%" />

<br />

# BLANKET RUN

### *"Turning donated blankets into warmth, one delivery at a time."*

<p>
  <a href="https://blanketrun.dcxjkc58q4r46.amplifyapp.com">
    <img src="https://img.shields.io/badge/Live_App-Blanket_Run-1d4ed8?style=for-the-badge&logo=amazonamplify&logoColor=white" alt="Live App" />
  </a>
  <a href="https://github.com/sdmazaharmehadi7/blanket-run">
    <img src="https://img.shields.io/badge/Winter_Hacks-Submission-0284c7?style=for-the-badge&logo=snowflake&logoColor=white" alt="Winter Hacks Submission" />
  </a>
  <img src="https://img.shields.io/badge/Region-ap--southeast--2-0f172a?style=for-the-badge&logo=amazonaws&logoColor=white" alt="AWS Region ap-southeast-2" />
</p>

<p>
  <img src="https://img.shields.io/badge/React-19-0f172a?style=flat-square&logo=react&logoColor=61DAFB" alt="React 19" />
  <img src="https://img.shields.io/badge/JavaScript-ES2024-0f172a?style=flat-square&logo=javascript&logoColor=F7DF1E" alt="JavaScript" />
  <img src="https://img.shields.io/badge/Vite-8-0f172a?style=flat-square&logo=vite&logoColor=646CFF" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-0f172a?style=flat-square&logo=tailwindcss&logoColor=38BDF8" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Python-3.12-0f172a?style=flat-square&logo=python&logoColor=3776AB" alt="Python 3.12" />
  <img src="https://img.shields.io/badge/AWS_Amplify-Hosting-1d4ed8?style=flat-square&logo=awsamplify&logoColor=white" alt="AWS Amplify" />
  <img src="https://img.shields.io/badge/AWS_Lambda-Serverless-1d4ed8?style=flat-square&logo=awslambda&logoColor=white" alt="AWS Lambda" />
  <img src="https://img.shields.io/badge/Amazon_DynamoDB-NoSQL-1d4ed8?style=flat-square&logo=amazondynamodb&logoColor=white" alt="Amazon DynamoDB" />
  <img src="https://img.shields.io/badge/API_Gateway-HTTP_API-1d4ed8?style=flat-square&logo=amazonapigateway&logoColor=white" alt="Amazon API Gateway" />
  <img src="https://img.shields.io/badge/Amazon_Cognito-JWT_Auth-1d4ed8?style=flat-square&logo=amazonaws&logoColor=white" alt="Amazon Cognito" />
  <img src="https://img.shields.io/badge/Amazon_S3-Presigned_Media-1d4ed8?style=flat-square&logo=amazons3&logoColor=white" alt="Amazon S3" />
  <img src="https://img.shields.io/badge/AWS_SAM-IaC-1d4ed8?style=flat-square&logo=amazonaws&logoColor=white" alt="AWS SAM" />
</p>

<p>
  <a href="https://blanketrun.dcxjkc58q4r46.amplifyapp.com"><strong>Open Live Production App</strong></a> ·
  <a href="#our-solution"><strong>Solution</strong></a> ·
  <a href="#four-coordinated-portals"><strong>Portals & Roles</strong></a> ·
  <a href="#keeping-inventory-honest--our-biggest-engineering-challenge"><strong>Engineering Deep-Dive</strong></a> ·
  <a href="#aws-serverless-architecture"><strong>AWS Architecture</strong></a> ·
  <a href="#local-development-setup"><strong>Local Setup</strong></a>
</p>

</div>

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Overview

**Blanket Run – Winter Relief Network** is a full-stack AWS serverless humanitarian logistics platform that coordinates winter-essential donations (blankets, jackets, sweaters, and warm clothing) from household donors to Admin-verified NGO shelters through claim-based community volunteers.

- **Live Production URL:** [https://blanketrun.dcxjkc58q4r46.amplifyapp.com](https://blanketrun.dcxjkc58q4r46.amplifyapp.com)
- **GitHub Repository:** [https://github.com/sdmazaharmehadi7/blanket-run](https://github.com/sdmazaharmehadi7/blanket-run)
- **Hackathon Track:** Winter Hacks Submission

---

## Problem Statement

Every winter, generous donors want to contribute blankets, jackets, and warm clothes, while local shelters struggle with severe cold-weather shortages. Yet informal relief drives break down in four predictable ways:

1. **Broken accountability after listing:** Donors post items in chats or forms with no visibility into which shelter received them or when pickup actually happened.
2. **Inventory races & double promises:** Multiple shelters or volunteers claim the same donation batch, leaving families without promised supplies.
3. **Privacy & vetting gaps:** Unverified organizations risk intercepting supplies, while donor home addresses cannot safely be broadcast publicly before a real pickup assignment.
4. **Unverified handovers:** Without pickup confirmation codes, organizations cannot distinguish scheduled pickups, collected packages, and verified shelter drop-offs.

---

## Our Solution

Blanket Run replaces ad-hoc coordination with a **transactional, role-isolated winter logistics network**:

- **Server-enforced roles (`DONOR`, `NGO`, `VOLUNTEER`, `ADMIN`)** backed by Amazon Cognito JWT verification and authoritative DynamoDB user profiles.
- **Deterministic Donation-to-NGO Matching Engine** scoring candidate donations on location distance, item fit, quantity fulfillment, and shelter urgency without leaking donor street addresses until volunteer approval.
- **Atomic DynamoDB transactions (`TransactWriteItems`)** protecting partial donation allocations, shelter requirement fulfillment, and single-winner volunteer claim approvals.
- **Volunteer-requested, donor-disclosed 6-digit Pickup OTPs** enforcing verified in-person handover before items transition into transit and shelter completion.
- **9-Stage Live Tracking Timeline & Client-Side Query Caching** giving every participant clear lifecycle visibility and instant navigation across dashboard views.

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Main Features

| Capability | Details Implemented in Code |
| :--- | :--- |
| **Role-Isolated Auth & RBAC** | Cognito email/password SRP via AWS Amplify v6, server-side `PostConfirmation` + `POST /me/initialize` profile recovery, strict role validation, and `PENDING_VERIFICATION` gating for unapproved NGOs. |
| **Multi-Factor Matching Engine** | Server-side filtering and deterministic scoring (`matching_service.py`, `matching_filters.py`, `matching_scoring.py`, `matching_explanations.py`) with 100-point breakdowns across Location, Item Fit, Quantity, and Urgency. |
| **Private Photo Uploads** | Presigned S3 `PUT`/`GET` URLs scoped to the authenticated donor's prefix with server-side `head_object` checks (JPEG, PNG, WebP, `1 byte – 5 MB`, up to `4` photos per donation). |
| **Partial Allocations & Claims** | NGOs can claim exact needed quantities (leaving remaining units available); multiple volunteers can submit `PENDING` claims while NGOs atomically approve one assignee. |
| **9-Stage Shipment Tracking** | Real-time chronological events (`Submitted` → `Accepted` → `Assigned` → `Scheduled` → `Arrived` → `OTP Verified` → `Collected` → `Delivered` → `Completed`). |
| **In-App Notifications** | Role-scoped notifications table (`BlanketRun-Notifications`) with unread counts, shared cache key synchronization, and one-click mark-read actions. |
| **Instant Sidebar Caching** | `@tanstack/react-query` per-user & per-role cache keys (`['br', userId, role, domain]`), automatic mutation invalidation, auth-clear guards, and a global Refresh control. |
| **Winter UI & Accessibility** | Glassmorphic winter-blue theme, toggleable canvas snowfall with `prefers-reduced-motion` support, independent `50vh` scrollable lists, and a centered snowball loader. |

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Four Coordinated Portals

| Role | Access & Gating | Core Capabilities |
| :--- | :--- | :--- |
| **Donor** | Public signup → Active immediately (`/dashboard/donor`) | • Create, edit, and cancel donations across `Blankets`, `Jackets`, `Sweaters`, `Winter Clothes`, and `Other`<br>• Upload verified donation photographs to private S3 storage<br>• Review NGO-accepted allocations and confirm proposed pickup schedules<br>• View donor-only 6-digit pickup OTPs once an assigned volunteer requests verification<br>• Inspect live 9-stage tracking timelines and chronological event logs |
| **NGO / Shelter** | Signup sets `PENDING_VERIFICATION` until Admin approval (`/ngo/*`) | • Maintain organization profile, service radius, and pickup capabilities<br>• Create, update, and close winter supply requirements (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`)<br>• Browse ranked matching donations and accept full or partial quantities atomically<br>• Review competing volunteer claims, approve one assignee, propose pickup windows, and resolve mid-route excess inventory<br>• Confirm shelter delivery receipt and completion |
| **Volunteer** | Public signup → Active immediately (`/volunteer/*`) | • Configure live dispatch availability (`AVAILABLE`, `BUSY`, `UNAVAILABLE`), transport type, carrying capacity, and skills<br>• Filter available pickup tasks by city, distance, category, date, and transport<br>• Submit and withdraw pickup claims (`PENDING`, `APPROVED`, `REJECTED`, `NOT_SELECTED`, `WITHDRAWN`)<br>• Access unlocked donor pickup addresses upon NGO approval (capped at `3` concurrent active tasks)<br>• Mark `Arriving` → `Arrived` → `Request Pickup OTP` → `Verify OTP` → `Collected` → `In Transit` → `Delivered`, report delays, and view area collection points & shelter needs |
| **Administrator** | Private `/admin/login` only; no public signup (`/admin/dashboard`) | • Authenticated via Cognito + authoritative DynamoDB verification (`role=ADMIN`, `status=ACTIVE`)<br>• Filter NGO applications by verification status (`PENDING_VERIFICATION`, `ACTIVE`, `REJECTED`)<br>• Search shelter applications and inspect contact, address, and registration details<br>• Approve NGOs (`ACTIVE`) or reject with mandatory documented reasons (`REJECTED`) using conditional writes |

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Keeping Inventory Honest – Our Biggest Engineering Challenge

In relief logistics, a single unit mismatch means either a donor awaits a duplicate pickup or a shelter counts blankets that no longer exist. Below is how the backend prevents concurrency races, inventory drift, and premature handovers in production:

### 1. Concurrent Volunteer Claims & Single-Winner Approval
- **Problem:** Two volunteers frequently spot and claim the same open pickup allocation simultaneously, or an NGO administrator clicks approve on two competing applications near the same instant.
- **How we solve it (`backend/src/services/claims_repo.py`):**
  - **Claim submission (`submit_volunteer_claim`):** Allows multiple volunteers to submit `PENDING` claims on an unassigned allocation (a claim does *not* reserve stock or unlock donor addresses), enforces duplicate-claim prevention (`attribute_not_exists(claimId)` plus client idempotency keys `clientRequestId`), and enforces the workload cap (`MAX_VOLUNTEER_CONCURRENT_TASKS = 3`) using `volunteerId-createdAt-index`.
  - **Atomic single-winner approval (`approve_volunteer_claim`):** Executes an atomic DynamoDB `TransactWriteItems` across both `BlanketRun-Allocations` and `BlanketRun-VolunteerClaims` using optimistic locking (`assignmentVersion`), verifying the allocation is still assignable (`UNASSIGNED` or `REASSIGNMENT_REQUIRED`) and the claim is still `PENDING`. If two approvals race, only one transaction succeeds; competing `PENDING` claims are subsequently marked `NOT_SELECTED` conditionally (`#cs = :pending`) and notified.

### 2. Atomic Partial Allocations & Inventory Consistency
- **Problem:** Accepting partial donation quantities (e.g., `1` jacket from a `20`-jacket listing) must simultaneously update donor remaining supply, create an allocation record, and advance NGO requirement fulfillment without ever overwriting the original donated total.
- **How we solve it (`backend/src/services/allocations_repo.py` & `donations_repo.py`):**
  - `accept_donation_as_ngo` performs a conditional `TransactWriteItems` operation verifying `quantityAvailable >= requestedQuantity` on `BlanketRun-Donations`, creating the `BlanketRun-Allocations` item with distinct `requestedQty`, `allocatedQty`, and lifecycle fields, and conditionally incrementing fulfillment on the linked `BlanketRun-Requirements` record.
  - Across portals and tracking views, original `quantity`, `quantityAvailable`, `quantityAllocated`, and `quantityDelivered` remain strictly separated.

### 3. Changing NGO Requirements & Mid-Route Excess Resolution
- **Problem:** Shelters occasionally reduce or close a requirement after an allocation was already accepted or picked up.
- **How we solve it (`backend/src/services/requirements_repo.py` & `allocations_repo.py`):**
  - `update_ngo_requirement` and `close_ngo_requirement` invoke `_flag_affected_allocations`, using conditional updates (`attribute_exists(allocationId) AND #s = :curStatus`) to detect excess committed quantities and flag them for resolution (`resolve_excess_intervention`) without silently mutating items already in transit.

### 4. Donor-Disclosed, Single-Use Pickup OTP & Verified Handover
- **Problem:** Generating pickup codes too early exposes verification tokens, while simple numeric checks invite brute-force or replay attempts.
- **How we solve it (`backend/src/services/allocations_repo.py`):**
  - **On-demand issuance:** Pickup OTPs are never generated during NGO acceptance or volunteer approval; generation occurs only when the assigned volunteer explicitly calls `POST /allocations/{allocationId}/otp/request` while at an eligible arrival stage (`OTP_ELIGIBLE_STATUSES`).
  - **Cryptographic storage & lockouts:** Only a cryptographic hash is stored in DynamoDB (never returned in volunteer responses or logs), paired with a **5-minute TTL (`OTP_TTL_SECONDS = 300`)**, a **5-attempt lockout (`OTP_MAX_ATTEMPTS = 5`)**, invalidation of prior OTPs upon reissue, and single-use conditional locking (`otpUsed`) enforcing the exact sequence `OTP_VERIFIED` → `COLLECTED` → `IN_TRANSIT` → `DELIVERED` → `COMPLETED`.

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## AWS Serverless Architecture

```mermaid
flowchart TD
    User["Donors · NGOs · Volunteers · Admin<br/>(Desktop & Mobile Browsers)"]
    Amplify["AWS Amplify Hosting<br/>blanket-run · branch: blanketrun<br/>https://blanketrun.dcxjkc58q4r46.amplifyapp.com"]
    CF["S3 + CloudFront OAC (Rollback)<br/>d11kn04r52amnb.cloudfront.net"]
    Cognito["Amazon Cognito User Pool<br/>ap-southeast-2_yIYYSsFOh<br/>JWT Auth & PostConfirmation Trigger"]
    APIGW["Amazon API Gateway HTTP API<br/>h7ulo6m4s1 · Cognito JWT Authorizer<br/>67 Protected Routes + Scoped CORS"]
    Lambda["AWS Lambda (11 Functions · Python 3.12 arm64)<br/>Auth · Donations · Uploads · Matching<br/>Allocations · Claims · Requirements · Notifications · Admin"]
    DDB["Amazon DynamoDB (6 Tables + GSIs)<br/>Users · Donations · Allocations<br/>VolunteerClaims · Requirements · Notifications"]
    S3Photos["Amazon S3 (Private Photos Bucket)<br/>AES-256 · Block Public Access<br/>Presigned PUT / GET (head_object verified)"]

    User -->|"HTTPS + SPA Routing"| Amplify
    User -.->|"Preserved Rollback"| CF
    User <-->|"SRP Login & JWT Tokens"| Cognito
    Amplify -->|"Authenticated JSON API Calls"| APIGW
    Amplify <-->|"Direct Presigned Photo PUT / GET"| S3Photos
    APIGW -->|"Verified JWT sub Claims"| Lambda
    Cognito -->|"PostConfirmation Hook"| Lambda
    Lambda <-->|"Conditional Writes & TransactWriteItems"| DDB
    Lambda -->|"Generate Presigned URLs & head_object"| S3Photos
```

### AWS Service Responsibilities

| AWS Service | Resource / Identifier (`ap-southeast-2`) | Role in Blanket Run |
| :--- | :--- | :--- |
| **AWS Amplify Hosting** | App `blanket-run` (`dcxjkc58q4r46`), branch `blanketrun` | Primary HTTPS production hosting for the React SPA with `200` SPA rewrite rules. |
| **Amazon CloudFront + S3** | Stack `blanket-run-frontend`, Dist `E2JFAV6JMLPD1G` | Preserved OAC static hosting stack (`https://d11kn04r52amnb.cloudfront.net`) retained as rollback option. |
| **Amazon Cognito** | User Pool `ap-southeast-2_yIYYSsFOh`, Client `1t5439m1jhdpkbdjpp7ru3hft2` | User signup, email verification, password/SRP authentication, `custom:requestedRole`, and JWT issuance. |
| **Amazon API Gateway** | HTTP API `h7ulo6m4s1` | Enforces `CognitoJwtAuthorizer` on all 67 application routes and scoped CORS (`localhost:5173`, CloudFront, Amplify). |
| **AWS Lambda** | 11 Python 3.12 (`arm64`) functions in `blanket-run-auth` | Executes stateless authorization, matching, transactional allocations, claims, OTPs, notifications, and admin oversight. |
| **Amazon DynamoDB** | `BlanketRun-Users`, `BlanketRun-Donations`, `BlanketRun-Allocations`, `BlanketRun-VolunteerClaims`, `BlanketRun-Requirements`, `BlanketRun-Notifications` | Pay-per-request NoSQL storage with Point-in-Time Recovery (`PITR`) on operational tables and GSIs for fast scoped queries. |
| **Amazon S3 (Media)** | `blanket-run-auth-blanketrunphotosbucket-fkayxftzyl9v` | Private encrypted bucket (all public access blocked) storing donor item photographs via short-lived presigned URLs. |
| **AWS SAM** | [template.yaml](file:///Users/sayyadmazaharmehadi/wemakedevs/blanket-run/template.yaml) | Infrastructure as Code defining backend tables, least-privilege IAM roles, Lambdas, HTTP API routes, and CORS. |

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend UI & State** | React 19, Vite 8, JavaScript (ES Modules), Tailwind CSS v4, React Router 7, `@tanstack/react-query` v5, `lucide-react` |
| **Frontend Auth & Quality** | AWS Amplify JS v6 (`aws-amplify/auth`), `oxlint`, Node built-in test runner (`node --test`) |
| **Backend Compute & Logic** | Python 3.12 (`arm64`), `boto3`, deterministic matching engine (`backend/src/matching/`) |
| **Backend Testing & IaC** | `pytest`, AWS SAM CLI (`sam validate --lint`, `sam build`), AWS CloudFormation |
| **Database & Storage** | Amazon DynamoDB (`TransactWriteItems` + GSIs), Amazon S3 (AES-256 private bucket + presigned URLs) |
| **Hosting & Delivery** | AWS Amplify Hosting (production), Amazon S3 + CloudFront OAC (rollback) |

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Project Structure

```text
blanket-run/
├── template.yaml                         # AWS SAM template (DynamoDB tables, 11 Lambdas, HTTP API, S3 Photos, CORS)
├── frontend-hosting.yaml                 # CloudFormation stack for private S3 + CloudFront OAC rollback hosting
├── docs/
│   └── assets/                           # Winter README animated GIFs & curated UI screenshots
├── backend/
│   ├── local_server.py                   # Local HTTP server bridging Lambda handlers to local JSON stores for dev/E2E
│   ├── requirements-dev.txt              # Backend development/test dependencies
│   ├── src/
│   │   ├── requirements.txt              # Lambda runtime dependencies
│   │   ├── handlers/                     # 11 Lambda entrypoints (me, initialize_profile, update_profile,
│   │   │                                 # post_confirmation, admin_ngos, donations, donation_uploads,
│   │   │                                 # allocations, ngo_requirements, notifications)
│   │   ├── matching/                     # Deterministic matching pipeline (models, filters, scoring, explanations, service)
│   │   ├── services/                     # DynamoDB repositories (users, donations, allocations, claims, requirements, notifications)
│   │   └── utils/                        # Shared JWT claim extraction, Decimal JSON serialization, HTTP responses
│   └── tests/                            # 6 pytest suites covering auth, donations, lifecycle, matching, NGO, volunteer concurrency
└── frontend/
    ├── index.html                        # SPA entry document & winter font imports
    ├── package.json                      # Dependencies & scripts (dev, build, lint, preview)
    ├── vite.config.js                    # Vite + React + Tailwind CSS v4 configuration
    ├── .oxlintrc.json                    # Linter ruleset
    ├── .env.example                      # Safe template for Cognito & API Gateway environment variables
    ├── public/favicon.svg                # Application icon
    ├── src/
    │   ├── App.jsx                       # Route definitions & role-protected portal routing
    │   ├── api/                          # API modules + shared authedJsonRequest & GET concurrency queue/retry
    │   ├── auth/                         # Amplify Auth v6 setup, AuthProvider session lifecycle, useAuth hook
    │   ├── components/                   # Role UI panels (auth, branding, dashboard, donations, layout, ngo, notifications, snow, ui, volunteer)
    │   ├── config/navigation.js          # Role-isolated sidebar items & ordering
    │   ├── pages/                        # Login, Signup, Profile, Notifications, NotFound, Admin, Donor, NGO, Volunteer pages
    │   ├── query/                        # React Query client, user/role keys, mutation invalidators, global loader store
    │   ├── snow/                         # Configurable snowfall particle engine & config
    │   └── utils/                        # Role routing, donation/photo validation, 9-stage progress logic, pending profile cache
    └── tests/                            # 6 Node test suites covering auth, caching, donor, NGO, UI refinement, volunteer modules
```

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Screenshots & Demo

<table>
  <tr>
    <td width="50%" align="center">
      <strong>Donor Workspace Overview</strong><br /><br />
      <img src="./docs/assets/screenshot-donor-dashboard.png" alt="Blanket Run Donor Dashboard Overview" width="100%" />
    </td>
    <td width="50%" align="center">
      <strong>9-Stage Donation Tracking Timeline</strong><br /><br />
      <img src="./docs/assets/screenshot-tracking-timeline.png" alt="Blanket Run 9-Stage Donation Tracking Timeline" width="100%" />
    </td>
  </tr>
</table>

> **Demo Video:** `[Demo Video Placeholder — Add walkthrough video link here once recorded]`

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Local Development Setup

### Prerequisites
- Node.js `20+` (or `22+`/`24+`) and `npm`
- Python `3.12` (recommended for matching the Lambda runtime) and `pytest`
- AWS SAM CLI `1.175+` (for template validation and SAM builds)

### 1. Clone the Repository

```bash
git clone https://github.com/sdmazaharmehadi7/blanket-run.git
cd blanket-run
```

### 2. Configure Frontend Environment Variables

Copy the example environment file and populate your non-secret AWS Cognito and API Gateway values:

```bash
cp frontend/.env.example frontend/.env.local
```

`frontend/.env.local` expects:

```env
VITE_AWS_REGION=ap-southeast-2
VITE_COGNITO_USER_POOL_ID=ap-southeast-2_yIYYSsFOh
VITE_COGNITO_CLIENT_ID=1t5439m1jhdpkbdjpp7ru3hft2
VITE_API_BASE_URL=https://your-api-id.execute-api.ap-southeast-2.amazonaws.com
```

> **Security Note:** Never place AWS access keys, secret keys, admin passwords, or private tokens in `frontend/.env.*` files. Frontend bundles intentionally only reference public Cognito identifiers and the HTTPS API Gateway endpoint.

### 3. Install Dependencies & Run Frontend Locally

```bash
cd frontend
npm install
npm run dev
```

The React development server starts at `http://localhost:5173`. (For isolated offline backend testing against local JSON storage, `python3 backend/local_server.py` runs the exact Lambda handlers locally on port `3001`.)

### 4. Run Backend Tests & SAM Validation

From the repository root:

```bash
python3 -m pip install -r backend/requirements-dev.txt
pytest backend/tests -v
sam validate --lint
sam build
```

### 5. Build Frontend for Production

```bash
cd frontend
npm run lint
npm run build
```

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Testing & Quality Verification

All automated suites and static checks were executed directly on the `main` branch:

| Check | Command | Verified Result |
| :--- | :--- | :--- |
| **Frontend Lint** | `cd frontend && npm run lint` (`oxlint`) | **0 warnings, 0 errors** across 70 files |
| **Frontend Unit & Integration Tests** | `cd frontend && node --test tests/*.test.mjs` | **29 / 29 passed** (`authAndProfile`, `cachingPerformance`, `donorModule`, `ngoModule`, `uiRefinement`, `volunteerModule`) |
| **Frontend Production Build** | `cd frontend && npm run build` | Succeeded (`vite build` → `frontend/dist`) |
| **Backend Automated Tests** | `pytest backend/tests -v` | **38 / 38 passed** (auth, donations/S3, 11-step lifecycle/OTP, matching engine, NGO requirements, volunteer claim concurrency & GSI checks) |
| **Infrastructure Validation** | `sam validate --lint` | Valid SAM template (`template.yaml`) |

<img src="./docs/assets/snow-divider.gif" alt="" width="100%" />

## Deployment

Blanket Run runs a split serverless deployment in **`ap-southeast-2` (Sydney)**:

1. **Frontend (Primary — AWS Amplify Hosting):**
   - App `blanket-run` (`dcxjkc58q4r46`), production branch `blanketrun`, deployed manually from `frontend/dist` with SPA `200` rewrite rules.
   - Live HTTPS URL: **[https://blanketrun.dcxjkc58q4r46.amplifyapp.com](https://blanketrun.dcxjkc58q4r46.amplifyapp.com)**
2. **Backend (AWS SAM / CloudFormation stack `blanket-run-auth`):**
   - Amazon API Gateway HTTP API (`h7ulo6m4s1`) enforcing Cognito JWT authorization (`ap-southeast-2_yIYYSsFOh`) and scoped origin CORS (`http://localhost:5173`, CloudFront, and Amplify).
   - 11 Python 3.12 (`arm64`) Lambda functions backed by 6 Amazon DynamoDB tables (`Retain` policies + PITR on operational tables) and private AES-256 Amazon S3 photo storage.
3. **Frontend Rollback Option (`blanket-run-frontend`):**
   - Private S3 bucket (`blanket-run-web-149240483713-ap-southeast-2`) + CloudFront OAC distribution (`E2JFAV6JMLPD1G`) preserved at `https://d11kn04r52amnb.cloudfront.net`.

---

## Security & Authentication Highlights

- **Zero trusted frontend roles:** Backend Lambdas extract verified user identity solely from Cognito JWT `sub` claims and read authoritative `role` and `status` from `BlanketRun-Users`.
- **Privilege escalation blocked:** Public signup/initialization can never mint `ADMIN` accounts; self-submitted NGO registrations start at `PENDING_VERIFICATION` until an active Admin approves them.
- **Location privacy:** Donor street addresses remain redacted from discovery feeds and matching responses until an NGO approves a specific volunteer pickup claim.
- **Least-privilege IAM & strict CORS:** Each Lambda receives scoped DynamoDB/S3 permissions for its tables/prefixes, and API Gateway + S3 reject unauthenticated calls and untrusted origins (no `*` wildcard origins).

---

## Future Improvements

- Real-time WebSocket / AppSync push updates to complement manual Refresh and cached polling.
- Geocoding integration for automatic pickup latitude/longitude enrichment on donation submission.
- SMS / Email delivery notifications (Amazon SNS / SES) wired to volunteer OTP issuance and arrival alerts.
- Automated GitHub CI/CD pipeline deploying tested frontend builds and SAM updates cleanly on tag/release.

---

## Contributors, Acknowledgements & Hackathon Info

- **Contributors (verified from Git history):**
  - **mazahar** ([@sdmazaharmehadi7](https://github.com/sdmazaharmehadi7)) — Core architecture, Cognito/RBAC security, Donor/NGO/Volunteer/Admin workflows, matching engine, OTP lifecycle, React Query caching, and AWS deployment.
  - Branch history also integrates work from `development` and `chait` seamlessly into `main`.
- **Acknowledgements:** Built for **Winter Hacks**, inspired by community winter-relief volunteers and shelters coordinating warm essentials during peak winter demand.

<div align="center">
  <br />
  <img src="./docs/assets/snow-divider.gif" alt="" width="100%" />
  <br />
  <sub><strong>Blanket Run — Winter Relief Network</strong> · Built with React, Python 3.12, AWS Amplify, Lambda, API Gateway, DynamoDB, Cognito & S3</sub>
</div>
