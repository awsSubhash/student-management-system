require('dotenv').config();

const SID   = process.env.TWILIO_SID;
const TOKEN = process.env.TWILIO_TOKEN;
const FROM  = `whatsapp:${process.env.TWILIO_WA_FROM}`;
const TO    = 'whatsapp:+919661782736';                     // your test number
const TEMPLATE_SID = 'HXfe5ab5f00277942d4d4200328b4d403c';   // your existing template

(async () => {
  console.log('Testing Twilio →');
  console.log('  From:', FROM);
  console.log('  To  :', TO);
  console.log('  SID :', TEMPLATE_SID);

  const auth = Buffer.from(`${SID}:${TOKEN}`).toString('base64');
  const body = new URLSearchParams({
    From: FROM,
    To: TO,
    ContentSid: TEMPLATE_SID
    /* If your template has variables, add ContentVariables: '{"1":"value"}' */
  });

  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`,
    {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body
    }
  );
  const data = await res.json();
  console.log('\nResponse:', res.status, data.status || data.error_message || '');
  if (data.sid) console.log('Message SID:', data.sid);
  if (data.error_message) console.log('Error:', data.error_message, '(code', data.code + ')');
})();
