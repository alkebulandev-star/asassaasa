/* Static, offline knowledge base. Plain data — no logic. Written conservatively and
   biased to OVER-REFER: when unsure, the verdict sends the mother to a health worker. */

/* verdict: 'ok' (reassure) | 'watch' (see a health worker soon) | 'urgent' (go now) */
export const WORRIES = [
  { q: 'Baby hiccups a lot', tags: 'hiccup hiccups', verdict: 'ok',
    a: 'Very common and harmless in babies. Hiccups usually pass on their own. A short feed or some upright cuddle time can help.' },
  { q: 'Baby spits up / small vomit after feeds', tags: 'spit reflux posset vomit milk', verdict: 'watch',
    a: 'Small spit-ups (reflux) are normal if baby is gaining weight and is happy. Keep baby upright after feeds. Go to a clinic now if the vomit is green, baby vomits everything, or the tummy is swollen. See a health worker if vomiting is forceful (shooting out), has blood, or baby is losing weight.' },
  { q: 'Baby sneezes often', tags: 'sneeze sneezing nose', verdict: 'ok',
    a: 'Newborns sneeze to clear their tiny noses — it rarely means a cold. No action needed unless breathing is fast or difficult.' },
  { q: 'Green, seedy or runny poo', tags: 'poo poop stool green seedy', verdict: 'ok',
    a: 'Colour varies a lot, especially with breastfeeding. Green or seedy poo is usually fine. Watch for very watery, very frequent poo (possible diarrhoea) — then breastfeed more often and see a health worker, who can give ORS and zinc. Go now if baby is under 2 months, won’t feed, is very sleepy, has sunken eyes, has no wet nappy in 6 hours, or there is blood.' },
  { q: 'Baby has not pooed for a day or two', tags: 'constipation no poo stool', verdict: 'watch',
    a: 'Breastfed babies can safely go a few days. As long as the tummy is soft and baby is feeding and comfortable, watch and wait. Go to a clinic now if the belly is hard and swollen, or baby is vomiting. See a health worker if poo is hard pellets or has blood.' },
  { q: 'Baby cries a lot, especially in the evening', tags: 'cry crying colic fuss', verdict: 'watch',
    a: 'Evening fussiness and colic are common in the first months. Try the soothing steps in Cry & Soothe. See a health worker if the baby is inconsolable AND has fever, feeds poorly, or seems unwell. If you feel overwhelmed, put baby down safely on their back and step away for a few minutes. Never shake a baby.' },
  { q: 'Lots of gas / wind', tags: 'gas wind burp fart', verdict: 'ok',
    a: 'Normal. Burp baby during and after feeds, and try gentle tummy or bicycle-leg movements. Not a sign of illness on its own.' },
  { q: 'Flaky, crusty scalp (cradle cap)', tags: 'cradle cap scalp flaky dandruff', verdict: 'ok',
    a: 'Harmless and common. Gently massage a little clean oil, leave a while, then wash softly. It clears with time.' },
  { q: 'Sticky or goopy eye', tags: 'eye sticky discharge tear', verdict: 'watch',
    a: 'Often a blocked tear duct — clean gently with cooled boiled water from inner to outer corner. See a health worker if the eyelid is red/swollen, there is yellow-green pus, or baby seems unwell.' },
  { q: 'White patches in the mouth (thrush)', tags: 'thrush white mouth tongue', verdict: 'watch',
    a: 'White patches that do not wipe away can be thrush — easily treated. See a health worker for simple medicine, especially if it affects feeding.' },
  { q: 'Skin or eyes look yellow', tags: 'jaundice yellow', verdict: 'watch',
    a: 'This can be jaundice. Do a Jaundice check in daylight. Treat as URGENT if the palms or soles look yellow, the baby is very sleepy or feeds poorly, or yellowness shows in the first day of life.' },
  { q: 'Baby feels hot / has a fever', tags: 'fever hot temperature', verdict: 'urgent',
    a: 'A fever in a baby under 3 months is an emergency — go to a clinic now. In older babies, treat fever seriously, especially with poor feeding, a rash, fast breathing, or floppiness. Fever can also mean malaria — get tested quickly.' },
  { q: 'Baby is breathing very fast or the chest pulls in', tags: 'breathing fast chest pneumonia', verdict: 'urgent',
    a: 'Fast or laboured breathing, or the chest sucking in below the ribs, can mean pneumonia. Go to a clinic now.' },
  { q: 'Baby is very sleepy, floppy, or hard to wake', tags: 'sleepy floppy lethargic wake', verdict: 'urgent',
    a: 'A baby who will not wake to feed or feels floppy needs to be seen now. Go to the nearest clinic or hospital.' },
  { q: 'Fewer wet diapers than usual', tags: 'wet diaper urine dehydration milk', verdict: 'watch',
    a: 'Fewer than 6 wet diapers a day, or dark urine, can mean baby is not getting enough milk or is dehydrated. Offer more feeds and see a health worker if it does not improve quickly.' },
  { q: 'Red, swollen or smelly cord stump', tags: 'cord umbilical navel infection', verdict: 'urgent',
    a: 'Redness spreading around the cord, pus, swelling or a bad smell can mean a dangerous infection. Go to a clinic now. Keep the cord clean and dry; do not apply herbs or other substances — except chlorhexidine gel if your clinic gave it to you.' }
];

/* Poop colour guide — tap a colour. range: 'normal' | 'watch' | 'urgent' */
export const POOPS = [
  { color: '#E0A93B', label: 'Mustard / seedy', range: 'normal', note: 'Typical for breastfed babies. All good.' },
  { color: '#9A6B3F', label: 'Brown / tan', range: 'normal', note: 'Normal, common with formula. No worries.' },
  { color: '#5E7B43', label: 'Green', range: 'normal', note: 'Usually fine. If very watery and frequent, watch for diarrhoea.' },
  { color: '#2C2C2C', label: 'Black & tarry', range: 'urgent', note: 'Normal only in the first 2–3 days (meconium). After that, black can mean old blood — see a health worker now.' },
  { color: '#D8D2C4', label: 'Pale / white / clay', range: 'urgent', note: 'Pale or chalky poo can signal a liver problem (such as biliary atresia), which is best treated in the first 2 months. Go to a clinic and say you are worried about the liver.' },
  { color: '#EDE4B0', label: 'Pale yellow / faded', range: 'urgent', note: 'Poo that looks faded or much paler than mustard can also signal a liver problem — especially with yellow eyes or skin after 2 weeks, or dark yellow urine. Go to a clinic and say you are worried about the liver.' },
  { color: '#B23B3B', label: 'Red / blood', range: 'urgent', note: 'Blood in poo needs to be checked. Go to a clinic now.' },
  { color: '#C9A24B', label: 'Very watery, many times', range: 'watch', note: 'Possible diarrhoea — risk of dehydration. Keep feeding, give fluids/ORS, and see a health worker if it continues.' }
];

export const CRY_REASONS = [
  'Hungry — offer a feed',
  'Needs to burp / has wind',
  'Wet or dirty diaper',
  'Tired or overstimulated',
  'Too hot or too cold',
  'Wants closeness / to be held',
  'Unwell — check for fever or other danger signs'
];
export const SOOTHE_STEPS = [
  'Hold skin-to-skin against your chest',
  'Swaddle snugly (arms in, hips loose) — not too warm in hot weather, and stop once baby starts to roll',
  'While baby is awake and held, hold on the side or tummy across your arm — always lay baby on the back to sleep',
  'Shush / play a steady sound',
  'Gentle rocking or swaying',
  'Offer the breast or a clean finger to suck'
];

/* Nigeria NPI routine immunisation schedule (NPHCDA). Malaria vaccine (5, 6, 7, 15 months) is given
   only in some states, and HPV for girls at 9 years — ask your clinic. Review against NPHCDA before release. */
export const VACCINES = [
  { age: 'At birth', weeks: 0, items: [ { id: 'bcg', n: 'BCG' }, { id: 'opv0', n: 'OPV 0' }, { id: 'hepb0', n: 'Hepatitis B' } ] },
  { age: '6 weeks', weeks: 6, items: [ { id: 'penta1', n: 'Penta 1' }, { id: 'opv1', n: 'OPV 1' }, { id: 'pcv1', n: 'PCV 1' }, { id: 'rota1', n: 'Rota 1' }, { id: 'ipv1', n: 'IPV 1' } ] },
  { age: '10 weeks', weeks: 10, items: [ { id: 'penta2', n: 'Penta 2' }, { id: 'opv2', n: 'OPV 2' }, { id: 'pcv2', n: 'PCV 2' }, { id: 'rota2', n: 'Rota 2' } ] },
  { age: '14 weeks', weeks: 14, items: [ { id: 'penta3', n: 'Penta 3' }, { id: 'opv3', n: 'OPV 3' }, { id: 'pcv3', n: 'PCV 3' }, { id: 'rota3', n: 'Rota 3' }, { id: 'ipv', n: 'IPV 2' } ] },
  { age: '6 months', weeks: 26, items: [ { id: 'vita6', n: 'Vitamin A (1st dose)' } ] },
  { age: '9 months', weeks: 39, items: [ { id: 'measles1', n: 'Measles 1' }, { id: 'yf', n: 'Yellow fever' }, { id: 'mena', n: 'Meningitis (Men A)' } ] },
  { age: '12 months', weeks: 52, items: [ { id: 'vita12', n: 'Vitamin A (2nd dose)' } ] },
  { age: '15 months', weeks: 65, items: [ { id: 'measles2', n: 'Measles 2' } ] }
];

/* Postpartum MOTHER knowledge base — warm, validating, biased to support + escalate. */
export const MAMA_WORRIES = [
  { q: 'I just need someone to talk to', tags: 'talk lonely alone support listen friend overwhelmed', verdict: 'ok',
    a: 'I’m here, Mama — any time, day or night. Tell me what’s on your mind and we’ll sort what’s normal from what needs a look. And if you’d like a real person, you can talk to one of our counsellors, warmly and privately.' },
  { q: 'I feel sad and cry for no reason', tags: 'sad cry crying baby blues low mood weepy emotional tears', verdict: 'watch',
    a: 'In the first two weeks, “baby blues” — tears, mood swings, feeling fragile — are very common as your body settles. Be gentle with yourself, rest when you can, and let people help. If it lasts past two weeks, gets heavier, or you stop enjoying anything, that can be postnatal depression — please talk to a counsellor. It is common and very treatable.' },
  { q: 'I feel overwhelmed, like I’m not coping', tags: 'overwhelmed coping cant cope stress too much exhausted failing', verdict: 'watch',
    a: 'You are carrying a huge amount, and feeling overwhelmed does not make you a bad mother — it makes you human. Lower the bar (a fed, held baby is enough today) and ask one person for one real thing. If the feeling is constant or you feel hopeless, please reach out to a counsellor today. You don’t have to carry this alone.' },
  { q: 'I’m having scary thoughts about harm', tags: 'intrusive thoughts harm hurt scary dark suicide kill myself baby', verdict: 'urgent',
    a: 'First — having these thoughts does not make you a bad mother, and you are not alone; many mothers get frightening, unwanted thoughts. But please treat it as urgent and talk to someone now: a counsellor, a health worker, or a trusted person. If you feel you might act on it, get help immediately. You and your baby deserve support, and this can be helped.' },
  { q: 'I’m anxious and keep checking if baby is breathing', tags: 'anxious anxiety worry checking breathing paranoid panic cant relax fear', verdict: 'watch',
    a: 'Some worry is normal — your brain is wired to protect your baby. But if anxiety is constant, you can’t rest even when baby sleeps, your heart races, or fear takes over your day, that is postnatal anxiety — real and treatable. Try slow breathing and sharing the load, and talk to a counsellor if it isn’t easing.' },
  { q: 'I don’t feel a bond with my baby yet', tags: 'bond bonding love attachment dont feel connection numb', verdict: 'ok',
    a: 'This is more common than mothers admit, and it doesn’t mean anything is wrong with you. Bonding often grows slowly through ordinary care — feeding, skin-to-skin, talking to your baby. Give it time and be kind to yourself. If you also feel persistently low or numb, mention it to a health worker.' },
  { q: 'Am I a good mother? I feel guilty', tags: 'guilt good mother failing comparison not enough doubt', verdict: 'ok',
    a: 'That you worry about this is a sign you care deeply — that is what your baby needs most. There is no perfect mother. You are learning a brand-new person while healing your own body. Be as kind to yourself as you would be to a friend.' },
  { q: 'How much bleeding after birth is normal?', tags: 'bleeding lochia blood clots period postpartum heavy haemorrhage', verdict: 'urgent',
    a: 'Bleeding (lochia) that slowly lightens over a few weeks is normal. But soaking a pad in an hour or less, passing large clots, or feeling faint or dizzy is an emergency — go to the hospital now or call 112. A fever or a bad-smelling discharge can mean infection — see a health worker today.' },
  { q: 'My stitches / C-section area hurt', tags: 'stitches tear perineum csection c-section wound pain heal infection', verdict: 'watch',
    a: 'Some soreness is normal as you heal — keep the area clean and dry, rest, and use any pain relief you were advised. See someone soon if it becomes more red, hot, swollen, leaks pus or smells, or you get a fever — those can be signs of infection.' },
  { q: 'One breast is hard, red, hot and painful', tags: 'breast mastitis engorged hard red hot lump pain fever flu', verdict: 'urgent',
    a: 'A red, hot, painful area on the breast — especially with fever or feeling flu-like — can be mastitis. Keep feeding or expressing from that breast, rest, and see a health worker today; you may need treatment. Don’t wait it out.' },
  { q: 'I’m exhausted but can’t sleep even when baby sleeps', tags: 'tired exhausted sleep insomnia cant sleep rest mind racing', verdict: 'watch',
    a: 'Newborn tiredness is brutal and real. Sleep when you can, share night feeds if possible, keep things simple. But if you physically cannot sleep even when you have the chance, or your mind won’t switch off, tell a health worker — it can be part of postnatal anxiety or depression.' },
  { q: 'Night sweats and my hair is falling out', tags: 'sweats night sweat hair loss shedding hormones', verdict: 'ok',
    a: 'Both are normal hormone shifts after birth — your body is releasing the extra fluid and hair it held during pregnancy. They settle over the coming months. No action needed unless you feel unwell.' },
  { q: 'I feel angry or irritable all the time', tags: 'angry anger rage irritable snapping mood', verdict: 'watch',
    a: 'Irritability and anger can be part of low mood and exhaustion after birth — it doesn’t make you a bad mother. Rest and offload what you can. If the anger feels hard to control or is constant, please talk to a counsellor; it helps.' },
  { q: 'Bad headache, blurred vision or fits after birth', tags: 'headache vision blurred fits convulsion pre-eclampsia eclampsia blood pressure after birth', verdict: 'urgent',
    a: 'A severe headache that won’t go, blurred vision, pain under the ribs, or fits in the 6 weeks after birth can be a dangerous blood-pressure problem (pre-eclampsia can start after delivery). Go to the hospital now.' },
  { q: 'Seeing or hearing things, very confused, or not sleeping for days', tags: 'psychosis confused hallucination voices strange thoughts not sleeping paranoid', verdict: 'urgent',
    a: 'Feeling very confused, seeing or hearing things others don’t, having strange or frightening beliefs, or not sleeping at all for days can be postpartum psychosis — a medical emergency that is treatable. Ask someone to stay with you and get you to a hospital now.' },
  { q: 'When can we have sex, and family planning?', tags: 'sex intimacy contraception family planning birth control spacing', verdict: 'ok',
    a: 'There’s no rush — wait until you feel ready and any bleeding and healing have settled (often around 6 weeks). You can fall pregnant again before your first period returns, so ask a health worker about birth-spacing options that suit you, including while breastfeeding.' }
];

/* Milestones per CDC 'Learn the Signs. Act Early.' (2022) — items most children (75%+) reach by each age. */
export const MILESTONES = [
  { age: 'By 2 months', items: [ { id: 'm2a', t: 'Smiles at people' }, { id: 'm2b', t: 'Coos / makes sounds' }, { id: 'm2c', t: 'Follows things with eyes' }, { id: 'm2d', t: 'Holds head up briefly' } ] },
  { age: 'By 4 months', items: [ { id: 'm4a', t: 'Chuckles when you play' }, { id: 'm4b', t: 'Holds head steady' }, { id: 'm4c', t: 'Reaches for things' }, { id: 'm4d', t: 'Pushes up onto elbows on tummy' } ] },
  { age: 'By 6 months', items: [ { id: 'm6a', t: 'Rolls from tummy to back' }, { id: 'm6b', t: 'Babbles' }, { id: 'm6c', t: 'Sits with support (leans on hands)' }, { id: 'm6e', t: 'Laughs' } ] },
  { age: 'By 9 months', items: [ { id: 'm9a', t: 'Sits without support' }, { id: 'm9b', t: 'Passes things hand to hand' }, { id: 'm9c', t: 'Looks for hidden things' }, { id: 'm9d', t: 'Responds to own name' } ] },
  { age: 'By 12 months', items: [ { id: 'm12a', t: 'Pulls up to stand' }, { id: 'm12b', t: 'Says “mama” / “dada”' }, { id: 'm12c', t: 'Waves bye-bye' } ] }
];
export const MILESTONE_REDFLAG = 'Every baby grows at their own pace. But if your baby has clearly lost a skill, or is far behind these by the next age band, mention it to a health worker — early help works best.';

export const AFFIRMATIONS = [
  'You are exactly the mother your baby needs.',
  'A fed baby and a loved baby — you are doing the most important things.',
  'Rest when you can. Caring for yourself is caring for your baby.',
  'You do not have to be perfect. You only have to be present.',
  'This hard season will pass. You are stronger than you feel today.',
  'Asking for help is a sign of a good mother, not a weak one.'
];

export const SERVICES = [
  { n: 'Free immunisation', how: 'Free at any government Primary Health Centre (PHC). Bring your child’s card. Ask about immunisation days.' },
  { n: 'Antenatal & postnatal care', how: 'PHCs and general hospitals offer antenatal and after-birth checks, often free or low-cost.' },
  { n: 'Under-5 / well-baby clinic', how: 'Routine growth and health checks for children under 5 at your PHC.' },
  { n: 'Malaria testing & nets', how: 'PHCs provide malaria testing and free treated bed nets (LLINs). Test any fever quickly.' }
];

export const NEWBORN_CHECKLIST = [
  'Soft cotton clothes (several)', 'Cloth or disposable diapers', 'Clean blanket / wrapper',
  'Mild soap and a soft towel', 'A safe place to sleep (firm, flat)', 'Clean cup for expressed milk',
  'Cord-care item (as advised by your clinic)', 'Baby’s health/immunisation card'
];
export const HOSPITAL_BAG = [
  'ID and any clinic/ANC cards', 'Wrappers and a nightdress that opens for feeding', 'Sanitary pads',
  'Toiletries and a towel', 'Baby clothes, hat and blanket', 'Diapers and wipes',
  'Snacks and water', 'Some money / phone + charger'
];

/* WHO 2016 antenatal-care model — 8 contacts (replaced the old 4-visit model). The clinic
   sets the exact dates; some Nigerian clinics still use 4 visits. */
export const ANC_CONTACTS = [12, 20, 26, 30, 34, 36, 38, 40];

/* Pregnancy danger signs — band 'urgent' = go now, 'watch' = see a health worker soon.
   Copy lives in i18n (pregdanger.*). Screens, never diagnoses; always escalates. */
export const PREG_DANGER = [
  { key: 'pregdanger.bleeding', band: 'urgent' },
  { key: 'pregdanger.preeclampsia', band: 'urgent' },
  { key: 'pregdanger.convulsions', band: 'urgent' },
  { key: 'pregdanger.waters', band: 'urgent' },
  { key: 'pregdanger.movement', band: 'urgent' },
  { key: 'pregdanger.pain', band: 'urgent' },
  { key: 'pregdanger.fever', band: 'urgent' },
  { key: 'pregdanger.breathing', band: 'urgent' },
  { key: 'pregdanger.vomiting', band: 'watch' },
  { key: 'pregdanger.swellingSoon', band: 'watch' }
];

/* Week-banded "what's happening" tips (EDD is approximate, so bands not exact weeks). */
export const PREG_WEEKLY = [
  { max: 13, key: 'pregtip.tri1' },
  { max: 19, key: 'pregtip.tri2' },
  { max: 27, key: 'pregtip.w20' },
  { max: 35, key: 'pregtip.w28' },
  { max: 36, key: 'pregtip.tri3' },
  { max: 99, key: 'pregtip.w36' }
];

export const ARTICLES = {
  milk: { title: 'Is my baby getting enough milk?', icon: 'milk',
    body: '<p>The clearest sign is wet diapers. From day 5, a well-fed baby usually has <b>6 or more wet diapers</b> a day and is gaining weight.</p><h3>Good signs</h3><p>Baby feeds 8–12 times a day, you hear swallowing, and they settle after most feeds.</p><h3>See a health worker if</h3><p>Fewer than 6 wet diapers, very dark urine, the baby is hard to wake for feeds, or is losing weight.</p>' },
  jaundice: { title: 'Spotting jaundice early', icon: 'eye',
    body: '<p>Jaundice is a yellow colour in the skin or the white of the eyes. It is common in the first week, but high levels are dangerous.</p><h3>How to check</h3><p>In daylight, press gently on the baby’s nose or chest — if the skin looks yellow when you lift your finger, do a Jaundice check.</p><h3>Go now if</h3><p>Yellow reaches the <b>palms or soles</b>, the baby is very sleepy or feeds poorly, or yellowness appears in the first 24 hours.</p>' },
  sleep: { title: 'Safe sleep: back is best', icon: 'moon',
    body: '<p>Always lay your baby on the <b>back</b> to sleep, day and night.</p><h3>Make the sleep space safe</h3><p>Use a firm, flat surface. Keep pillows, thick blankets and soft toys away from the face. Do not let baby get too hot.</p><h3>Share a room, not a bed</h3><p>Sleeping near you (but on their own safe surface) is safest, especially in the early months.</p>' },
  rush: { title: 'When to rush to the clinic', icon: 'alert',
    body: '<p>Go <b>now</b> if your baby has any of these:</p><h3>Danger signs</h3><p>Cannot feed or vomits everything · fits/convulsions · very sleepy or floppy · fast or difficult breathing · fever or feels very cold · yellow palms or soles · red/smelly cord · blue lips.</p><p>Use the Danger signs checker in the Check tab any time you are unsure.</p>' },
  malaria: { title: 'Protect against malaria', icon: 'shield',
    body: '<p>Malaria is a top killer of young children in Nigeria — and it is preventable.</p><h3>Every night</h3><p>Have the baby sleep under a treated bed net (LLIN), available free at PHCs.</p><h3>Any fever</h3><p>Get a malaria test quickly. Do not wait. Treated early, malaria is very treatable.</p>' },
  postpartum: { title: 'Caring for you after birth', icon: 'heart',
    body: '<p>Your health matters too. Rest, eat well, drink water, and keep your postnatal checkups.</p><h3>Get help NOW if you have</h3><p>Heavy bleeding (soaking a pad in under an hour) · severe headache or blurred vision · fever · a swollen, painful leg · or thoughts of harming yourself or the baby. These are emergencies.</p>' }
};
