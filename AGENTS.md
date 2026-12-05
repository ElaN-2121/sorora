# SORORA AGENTS.md
Hackathon MVP, MERN stack. Parent folder sorora/ with frontend/ and backend/.

## Rules
- Read this file before every task. Edit only files inside your assigned folder. Never rename contract fields.
- Read docs/ARCHITECTURE.md when you need to know how a feature should behave. If it conflicts with this file, AGENTS.md wins.
- Anything simulated (SMS, police/trainer responder, seeded area data, sample services) must carry simulated:true or sample:true in data and be labeled in the UI. Delivery states read 'Sent (simulation)', never 'delivered'.
- Never log or send to the AI: names, phone numbers, addresses, locations.
- User-facing language: 'you', or 'survivor' when a label is needed. Never 'victim'. No blame, no pressure to report or leave, no diagnosis.
- Never show 'delivered' unless delivery is confirmed. Failures must be visible.
- Zero trace: never put anything revealing in page titles, URLs, manifest names, cache names, console logs or storage keys. Keep the auth token in memory or sessionStorage only. Use neutral words everywhere.
- Emergency numbers: show only entries marked verified:true in the config. Never invent numbers, services, locations or hours.
- No option is pre-selected for escalation, consent, the SMS fallback or offline saving. She chooses.
- Accessibility: every control has an accessible label, tap targets are at least 48px, no meaning is carried by color alone.
- Theme: use theme tokens only. Never hard-code colors, fonts or radii in components.
- Languages: am and en are complete. om and ti cover only reviewed critical strings. Missing keys fall back to am or en and are marked 'coming soon'.

## Conventions
- JSON API under /api with Bearer JWT. Errors: {error:{code,message}}. Dates are ISO strings.
- Frontend env: VITE_API_URL, VITE_USE_MOCK. Backend env: MONGODB_URI, JWT_SECRET, ENC_KEY, GEMINI_API_KEY, GEMINI_MODEL, FRONTEND_ORIGIN, SIM_FAIL.

## Contract
POST /auth/register {phone,pin,language:'am'|'en'|'om'|'ti'} -> {token,user}
POST /auth/login {phone,pin} -> {token,user}; after 5 failed PINs -> 429 {error:{code:'LOCKED',retryAfterSeconds}}
GET /me -> user {id,language,anonymousCode,disguise:{name,icon},onboarded,offlineSmsFallback:boolean,offlineSave:boolean,reminderEnabled:boolean,reminderTime:'HH:MM'|null}
PATCH /me {language,disguise,onboarded,offlineSmsFallback,offlineSave,reminderEnabled,reminderTime}
GET /contacts -> [{id,name,phone,status:'invited'|'accepted',muted}]
POST /contacts {name,phone}; PATCH /contacts/:id {muted}; DELETE /contacts/:id
POST /contacts/:id/accept (demo only)
GET /escalation -> {configured:false} | {configured:true,firstContact,policeOptIn,graceMinutes}
PUT /escalation {firstContact:'contacts'|'none',policeOptIn:boolean,graceMinutes:number,duressCode?:string} (nothing is escalated until she saves it)
POST /alerts {location:{lat,lng},recipientIds:[],includeResponder:boolean} -> {id,status:'sent'|'partial'|'failed',recipients:[{contactId,state:'sent'|'failed',simulated:true}],responder?:{state,simulated:true}}
POST /alerts/:id/cancel; GET /alerts/:id
GET /checkins/pending -> [{id,type:'daily'|'home-safe',dueAt,status}]
POST /checkins/home-safe {dueInMinutes}
POST /checkins/:id/respond {response:'ok'|'hard'|'help'|'safe'|'snooze'}
POST /chat {message,history:[{role,text}],language,checkinType?:'daily'|'home-safe'} -> {reply,quickReplies:[string],suggestedActions?:['talk'|'find_services'|'contact_trusted'|'end_chat'],handoff:boolean,source:'ai'|'scripted'}
GET /services?type=&q= -> [{id,name,nameAm,type,address,hours,phone,lat,lng,verified,sample}]
GET /services/:id
POST /referrals {serviceId,consent:{shareFields:[string],anonymous:boolean},contactChannel:'none'|'sms'} -> {id,status,caseCode}
GET /referrals; POST /referrals/:id/withdraw -> {status:'withdrawn'}; PATCH /referrals/:id/status {status} (demo)
POST /reports {category:'physical'|'sexual'|'emotional'|'economic'|'online'|'other',description?,zoneId?,shareWithServiceId?,contactChannel:'none'|'sms'} -> {caseCode,status} (optional, anonymous, never required for help)

GET /reports/:caseCode -> {status,forwardedTo?:{name,simulated:true}} (no personal data, rate-limited)
POST /reports/:caseCode/forward {serviceId}
GET /consents -> [{id,purpose,recipient,grantedAt,revokedAt}]
POST /sim-sms {from,text} -> {replies:[string],menuState}
GET /areas -> [{zoneId,name,center:{lat,lng},reportCount,level:'insufficient'|'low'|'medium'|'high',lastUpdated,sample:true}]
GET /analytics/referrals -> {byService:[{serviceId,name,requested,completed}],completionRate:number,alertDeliveryRate:number,sample:true,suppressed:boolean}
POST /dev/fast-forward {minutes}; POST /dev/seed