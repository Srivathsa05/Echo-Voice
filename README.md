# Echo

**A patient recall assistant. Echo listens to a medical consultation and gives the patient something they can read, keep and act on.**

[Live demo (landing page)](https://echo-frontend-puce.vercel.app)

Patients forget much of what a doctor tells them soon after leaving the room: the dose, the warning sign, the follow-up date. Echo takes a recording of the consultation, transcribes it, rewrites it in plain language and suggests the questions the patient probably meant to ask.

## What you get from one recording

| Output | What it contains |
|---|---|
| Plain-language summary | Diagnosis, next steps, warnings, vitals, lifestyle advice and lab follow-ups, each tagged green, amber or red by urgency |
| Medication list | Name, dose, frequency and timing for every medicine mentioned |
| Forgotten questions | 5 to 7 questions about side effects, red flags, diet, follow-up and similar gaps |
| Transcript | The conversation split into Doctor and Patient turns |
| Specialty | A best guess at the doctor's specialty, used to organise history |
| Sharing | PDF download, or an SMS summary through Twilio |

## How it works

```mermaid
flowchart LR
    A[Upload or record] --> B[FFmpeg cleanup]
    B --> C[Whisper transcription]
    C --> D[GPT-4o-mini summary]
    D --> E[Question generation]
    E --> F[Dashboard, PDF, SMS]
    E -.optional.-> G[(PostgreSQL)]
```

1. **Capture.** The browser uploads an audio file (up to 10 MB) or a live microphone recording.
2. **Clean.** FFmpeg normalises loudness, filters to the speech range and compresses to MP3.
3. **Transcribe.** OpenAI Whisper returns timestamped segments. A rule-based scorer labels each one as Doctor or Patient.
4. **Analyse.** GPT-4o-mini produces the structured summary, then the question list, then the specialty.
5. **Deliver.** Progress is pushed to the browser over Socket.IO while this runs.

Speaker labels come from keyword heuristics, not voice recognition, so treat them as approximate.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, TanStack Router, Tailwind CSS 4, Radix UI, Framer Motion |
| Backend | Node.js 18+, Express, Socket.IO, Multer, FFmpeg, PDFKit, Joi, Helmet |
| AI | OpenAI Whisper and GPT-4o-mini |
| Storage and messaging | In-memory cache, optional PostgreSQL (Neon), optional Twilio |

## Getting started

You need Node.js 18 or newer and an OpenAI API key.

```bash
git clone https://github.com/Srivathsa05/Echo-Voice.git
cd Echo-Voice
```

**Backend**

```bash
cd backend
npm install
cp .env.example .env    # then edit the values below
npm run dev             # http://localhost:3001
```

**Frontend** (in a second terminal)

```bash
cd frontend
npm install
npm run dev             # http://localhost:5173
```

### Configuration

Set these in `backend/.env`:

| Variable | Required | Purpose |
|---|---|---|
| `OPENAI_API_KEY` | Yes | Transcription and analysis |
| `ALLOWED_EXTENSIONS` | For live recording | Use `mp3,wav,m4a,webm`. The example file omits `webm`, which is the format the browser records |
| `CORS_ORIGIN` | If the frontend is not on port 5173 | Allowed browser origin |
| `DATABASE_URL` | No | PostgreSQL connection string for persistent history |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | No | SMS sharing |

To use PostgreSQL, run `backend/schema.sql` against your database. The script drops existing Echo tables first, so run it only on a fresh or disposable database. Without a database, consultations live in memory for up to 24 hours and are lost on restart.

## API

Base URL: `http://localhost:3001/api`

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/upload` | Multipart audio with `doctorName` and `patientName`; starts processing |
| `POST` | `/record` | Same, with base64 audio in JSON |
| `GET` | `/process/:sessionId` | Processing status |
| `GET` | `/results/:sessionId` | Summary, questions and transcript |
| `POST` | `/chat` | Ask a question; include `sessionId` to answer from that consultation |
| `GET` | `/history`, `/history/:sessionId` | Past consultations |
| `POST` | `/export/pdf` | Download the PDF |
| `POST` | `/sms/send` | Send an SMS summary (needs database and Twilio) |
| `GET` | `/health` | Health check |

Socket.IO: emit `join-session` with a session ID, then listen for `processing-progress`.

## Project layout

```
Echo-Voice/
├── docs/              deployment and database guides
├── backend/
│   ├── src/
│   │   ├── routes/        HTTP endpoints
│   │   ├── services/      audio, transcription, analysis, PDF, SMS
│   │   ├── models/        data shapes and database queries
│   │   ├── middleware/    validation and error handling
│   │   └── server.js
│   └── schema.sql
└── frontend/
    └── src/
        ├── routes/        landing, dashboard, history
        └── components/    chat, voice and UI components
```

## Current limitations

- The dashboard calls `http://localhost:3001` directly, so processing works only with a locally running backend.
- The chat assistant reads only the last 2,000 characters of the transcript, plus the diagnosis, medications and warnings.
- Transcription is set to English. Other languages shown in the interface are planned.
- WhatsApp sharing is a placeholder.
- There is no authentication. Do not use real patient data on a public deployment.

## Deployment

Guides: [general](docs/DEPLOYMENT.md) · [backend on Render](docs/RENDER_BACKEND_DEPLOYMENT.md) · [frontend on Vercel](docs/VERCEL_FRONTEND_DEPLOYMENT.md) · [PostgreSQL](docs/POSTGRESQL_INTEGRATION.md)

## Contributors

Srivathsa Bhat, Sourabh and Pavana HG.

## A note on medical use

Echo is a memory aid and a prototype. It is not a medical device, and its output can be wrong. Confirm doses and instructions with your doctor.
