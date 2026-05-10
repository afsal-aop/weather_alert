require('dotenv').config();
const express = require('express');
const cors = require('cors');
const twilio = require('twilio');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Serve audio files statically so Twilio can fetch them
app.use('/audio', express.static(path.join(__dirname, '..', 'Fisherman_Alert_Audio')));
// Serve the main dashboard
app.use(express.static(path.join(__dirname, '..')));

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

// ─────────────────────────────────────────────────────────────────────────────
// FISHERMEN REGISTRY
// Add more fishermen here. language: "hi"|"kn"|"ml"|"ta"|"te"
// distanceKm: how far they are from shore (used for DTN simulation)
// ─────────────────────────────────────────────────────────────────────────────
const FISHERMEN = [
  {
    phone: "+918075034262",
    name: "Afsal (Demo)",
    language: "kn",   // Mangaluru = Karnataka = Kannada
    lat: 12.91,
    lon: 74.85,
    distanceKm: 2
  },
  // Add real fishermen below:
  // { phone: "+91XXXXXXXXXX", name: "Ramu",  language: "kn", lat: 12.90, lon: 74.86, distanceKm: 5 },
  // { phone: "+91XXXXXXXXXX", name: "Jose",  language: "ml", lat: 12.88, lon: 74.92, distanceKm: 12 },
];

// ─────────────────────────────────────────────────────────────────────────────
// STATE → LANGUAGE MAP (Indian coastal states)
// ─────────────────────────────────────────────────────────────────────────────
const STATE_LANGUAGE_MAP = {
  'gujarat': 'hi',
  'daman and diu': 'hi',
  'dadra and nagar haveli': 'hi',
  'maharashtra': 'hi',
  'goa': 'hi',
  'karnataka': 'kn',
  'kerala': 'ml',
  'lakshadweep': 'ml',
  'tamil nadu': 'ta',
  'puducherry': 'ta',
  'andhra pradesh': 'te',
  'telangana': 'te',
  'odisha': 'hi',
  'west bengal': 'hi',
  'andaman and nicobar islands': 'hi',
};

// Twilio voice TTS config per language
const VOICE_CONFIG = {
  kn: { voice: 'Polly.Kajal', language: 'hi-IN' }, // Kannada text via Hindi Polly (best available)
  ml: { voice: 'Polly.Kajal', language: 'hi-IN' },
  ta: { voice: 'Polly.Kajal', language: 'hi-IN' },
  te: { voice: 'Polly.Kajal', language: 'hi-IN' },
  hi: { voice: 'Polly.Kajal', language: 'hi-IN' },
};

// ─────────────────────────────────────────────────────────────────────────────
// SMS MESSAGES (shown in SMS body + as fallback)
// ─────────────────────────────────────────────────────────────────────────────
const SMS_MESSAGES = {
  RED: {
    hi: "आपातकाल: भीषण तूफान! तुरंत किनारे लौटें। समुद्र में न जाएं।",
    kn: "ತುರ್ತು: ತೀವ್ರ ಚಂಡಮಾರುತ. ತಕ್ಷಣ ತೀರಕ್ಕೆ ಮರಳಿ. ಸಮುದ್ರಕ್ಕೆ ಹೋಗಬೇಡಿ.",
    ml: "അടിയന്തരം: കനത്ത കൊടുങ്കാറ്റ്! ഉടൻ തീരത്തേക്ക് മടങ്ങുക. കടലിൽ പോകരുത്.",
    ta: "அவசரம்: கடுமையான புயல்! உடனே கரைக்கு திரும்புங்கள். கடலுக்கு செல்லாதீர்கள்.",
    te: "అత్యవసరం: తీవ్రమైన తుఫాను! వెంటనే తీరానికి తిరిగిరండి. సముద్రానికి వెళ్ళకండి.",
    en: "EMERGENCY: Severe storm! Return to shore immediately. Do NOT go to sea."
  },
  YELLOW: {
    hi: "चेतावनी: समुद्र अशांत है। सावधान रहें, तट के पास रहें।",
    kn: "ಎಚ್ಚರಿಕೆ: ಸಮುದ್ರ ಅಶಾಂತ. ಜಾಗ್ರತೆಯಿಂದಿರಿ. ತೀರದ ಹತ್ತಿರ ಇರಿ.",
    ml: "മുന്നറിയിപ്പ്: കടൽ അസ്ഥിരം. ജാഗ്രത പാലിക്കുക. തീരത്തിനടുത്ത് തങ്ങുക.",
    ta: "எச்சரிக்கை: கடல் கொந்தளிப்பாக உள்ளது. எச்சரிக்கையாக இருங்கள்.",
    te: "హెచ్చరిక: సముద్రం అశాంతంగా ఉంది. జాగ్రత్తగా ఉండండి.",
    en: "WARNING: Rough seas ahead. Be cautious and stay near shore."
  },
  GREEN: {
    hi: "सुरक्षित: समुद्र शांत है। आज मछली पकड़ना सुरक्षित है।",
    kn: "ಸುರಕ್ಷಿತ: ಸಮುದ್ರ ಶಾಂತ. ಇಂದು ಮೀನು ಹಿಡಿಯಬಹುದು.",
    ml: "സുരക്ഷിതം: കടൽ ശാന്തം. ഇന്ന് മത്സ്യബന്ധനം സുരക്ഷിതമാണ്.",
    ta: "பாதுகாப்பானது: கடல் அமைதியாக உள்ளது. இன்று மீன்பிடிப்பு பாதுகாப்பானது.",
    te: "సురక్షితం: సముద్రం శాంతంగా ఉంది. నేడు చేపలు పట్టడం సురక్షితం.",
    en: "SAFE: Sea conditions are calm. Safe to fish today."
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// AUDIO FILES MAP — served locally by this server
// Twilio will call these URLs to play during voice calls
// Format: /audio/{lang}_{level}.mp3
// ─────────────────────────────────────────────────────────────────────────────
function getAudioUrl(language, level) {
  const host = process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3001}`;
  const lang = language.toLowerCase();
  const lvl = level.toLowerCase();
  // e.g. /audio/ml_red.mp3
  return `${host}/audio/${lang}_${lvl}.mp3`;
}

// ─────────────────────────────────────────────────────────────────────────────
// SEND SMS
// ─────────────────────────────────────────────────────────────────────────────
async function sendSMS(fisherman, level, langOverride) {
  const lang = langOverride || fisherman.language;
  const msgs = SMS_MESSAGES[level];
  const localMsg = msgs[lang] || msgs.en;
  const body = `[FisherSafe ${level}]\n${localMsg}\n\n${msgs.en}`;

  try {
    const msg = await client.messages.create({
      body,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: fisherman.phone
    });
    console.log(`✅ SMS sent to ${fisherman.name} (${fisherman.phone}): ${msg.sid}`);
    return { success: true, sid: msg.sid };
  } catch (err) {
    console.error(`❌ SMS failed for ${fisherman.name}:`, err.message);
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MAKE VOICE CALL
// Uses 'alice' voice — works on ALL Twilio accounts (trial + paid)
// If PUBLIC_URL is set in .env → also plays regional MP3 before TTS
// ─────────────────────────────────────────────────────────────────────────────
async function makeVoiceCall(fisherman, level, langOverride) {
  const lang = langOverride || fisherman.language;
  const msgs = SMS_MESSAGES[level];

  let twiml;

  if (process.env.PUBLIC_URL) {
    // ✅ BEST: Play actual regional MP3 (requires ngrok / public URL in .env)
    const audioUrl = `${process.env.PUBLIC_URL}/audio/${lang}_${level.toLowerCase()}.mp3`;
    twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Play loop="2">${audioUrl}</Play>
  <Pause length="1"/>
  <Say voice="alice">${msgs.en}</Say>
</Response>`;
    console.log(`🔊 Using audio file: ${audioUrl}`);
  } else {
    // ✅ FALLBACK: Twilio 'alice' TTS — works on ALL accounts without ngrok
    twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Say voice="alice">
    This is an emergency alert from Fisher Safe.
    ${msgs.en}
    I repeat.
    ${msgs.en}
  </Say>
</Response>`;
    console.log(`🔊 Using alice TTS (set PUBLIC_URL in .env for regional MP3 audio)`);
  }

  try {
    const call = await client.calls.create({
      twiml,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: fisherman.phone
    });
    console.log(`📞 Call initiated to ${fisherman.name} (${fisherman.phone}) [lang=${lang}]: ${call.sid}`);
    return { success: true, sid: call.sid, language: lang };
  } catch (err) {
    console.error(`❌ Call failed for ${fisherman.name}:`, err.message);
    return { success: false, error: err.message };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN ALERT ENDPOINT
// Called by the frontend or by Person A's ML backend
// POST /alert
// Body: { level: "RED"|"YELLOW"|"GREEN", lat: 12.91, lon: 74.85, radius_km: 50 }
// ─────────────────────────────────────────────────────────────────────────────
app.post('/alert', async (req, res) => {
  // language: optional override detected from click/GPS location
  const { level, lat, lon, radius_km, language } = req.body;

  if (!['RED', 'YELLOW', 'GREEN'].includes(level)) {
    return res.status(400).json({ error: 'level must be RED, YELLOW, or GREEN' });
  }

  console.log(`\n${'='.repeat(60)}`);
  console.log(`🚨 ALERT RECEIVED: ${level} at (${lat}, ${lon}) — radius ${radius_km || 50}km`);
  console.log(`${'='.repeat(60)}`);

  // Filter fishermen in range
  const targeted = FISHERMEN.filter(f => f.distanceKm <= (radius_km || 50));
  console.log(`📍 Targeting ${targeted.length} fishermen in range`);

  const results = [];

  for (const fisherman of targeted) {
    // Use location-detected language if provided, else fisherman's registered language
    const effectiveLang = language || fisherman.language;
    console.log(`   Language for ${fisherman.name}: ${effectiveLang} (${language ? 'location-detected' : 'registered'})`);

    const result = {
      name: fisherman.name,
      phone: fisherman.phone,
      distanceKm: fisherman.distanceKm,
      language: effectiveLang
    };

    if (level === 'RED') {
      // RED: SMS + VOICE CALL (urgent — immediate danger)
      result.sms = await sendSMS(fisherman, level, effectiveLang);
      result.call = await makeVoiceCall(fisherman, level, effectiveLang);
    } else if (level === 'YELLOW') {
      // YELLOW: SMS + VOICE CALL (warning — caution needed)
      result.sms = await sendSMS(fisherman, level, effectiveLang);
      result.call = await makeVoiceCall(fisherman, level, effectiveLang);
    } else {
      // GREEN: SMS + VOICE CALL (daily safe-to-fish update)
      result.sms = await sendSMS(fisherman, level, effectiveLang);
      result.call = await makeVoiceCall(fisherman, level, effectiveLang);
    }

    results.push(result);
  }

  // Build DTN simulation payload for frontend visualization
  const dtnPayload = {
    alertId: `ALERT_${Date.now()}`,
    level,
    location: { lat, lon },
    timestamp: new Date().toISOString(),
    dtnHops: targeted.map(f => ({
      name: f.name,
      nodeId: f.phone.slice(-4),
      distanceKm: f.distanceKm,
      relayCapable: f.distanceKm <= 15,
      language: f.language
    }))
  };

  console.log('\n[DTN] Broadcast packet built for mesh simulation');

  res.json({
    status: 'dispatched',
    level,
    targeted: targeted.length,
    results,
    dtnSimulation: dtnPayload
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// LANGUAGE DETECTION — reverse geocodes lat/lon → state → language code
// GET /api/language?lat=12.91&lon=74.85
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/language', async (req, res) => {
  const { lat, lon } = req.query;
  if (!lat || !lon) return res.json({ language: 'kn', state: 'Unknown' });

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}`;
    const response = await fetch(url, {
      headers: { 'User-Agent': 'FisherSafe-AlertSystem/1.0 (hackathon demo)' }
    });
    const data = await response.json();
    const stateName = (data.address?.state || '').toLowerCase();
    const lang = STATE_LANGUAGE_MAP[stateName] || 'kn';
    console.log(`🌏 Language detection: (${lat},${lon}) → ${data.address?.state} → ${lang}`);
    res.json({
      language: lang,
      state: data.address?.state || 'Unknown',
      district: data.address?.county || data.address?.city || '',
    });
  } catch (err) {
    console.error('Language detection failed:', err.message);
    res.json({ language: 'kn', state: 'Unknown', error: err.message });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// HEALTH CHECK
// ─────────────────────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    twilioNumber: process.env.TWILIO_PHONE_NUMBER,
    fishermenRegistered: FISHERMEN.length,
    publicUrl: process.env.PUBLIC_URL || 'not set (using TTS fallback for calls)'
  });
});

const PORT = process.env.PORT || 3001;

app.listen(PORT, async () => {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`🌊 FisherSafe Alert Backend running on port ${PORT}`);
  console.log(`   Health: http://localhost:${PORT}/health`);
  console.log(`   Alert:  POST http://localhost:${PORT}/alert`);
  console.log(`${'='.repeat(60)}\n`);

  // ── AUTO-START NGROK for regional MP3 audio on calls ──────────────────────
  if (process.env.NGROK_AUTHTOKEN) {
    try {
      const ngrok = require('@ngrok/ngrok');
      const listener = await ngrok.forward({
        addr: PORT,
        authtoken: process.env.NGROK_AUTHTOKEN
      });
      process.env.PUBLIC_URL = listener.url();
      console.log(`✅ NGROK ACTIVE — Regional audio enabled!`);
      console.log(`   Public URL: ${process.env.PUBLIC_URL}`);
      console.log(`   Calls will now play: kn_red.mp3, ml_red.mp3, etc.\n`);
    } catch (err) {
      console.log(`⚠️  ngrok failed: ${err.message}`);
      console.log(`   Calls will use English TTS instead.\n`);
    }
  } else if (process.env.PUBLIC_URL) {
    console.log(`✅ PUBLIC_URL set — Regional audio enabled!`);
    console.log(`   ${process.env.PUBLIC_URL}\n`);
  } else {
    console.log(`ℹ️  For REGIONAL LANGUAGE audio on calls, add to backend/.env:`);
    console.log(`   NGROK_AUTHTOKEN=your_token_from_ngrok.com`);
    console.log(`   (Free signup at https://ngrok.com — takes 30 seconds)`);
    console.log(`   Calls will use English TTS until then.\n`);
  }
});
