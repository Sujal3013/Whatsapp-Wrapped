import type { Language, Tone } from "./captions";

/**
 * Other ready-made captions, beside the first set in captions.ts, so films without AI don't all read
 * the same. Same rules: no numbers, under 80 characters, savage only teases the user, and Hindi
 * lines avoid guessing anyone's gender. {B} becomes that person's name on the phone.
 */
export const MORE: Record<Language, Record<string, Record<Tone, string[]>>> = {
  english: {
    opening: { funny: ["Two thumbs. Two people. No plot.", "Based on a true story. Sadly."], sweet: ["Some stories are told in tiny messages."], savage: ["Every word here was your own choice."] },
    openingPart: { funny: ["Two people. One very tired keyboard.", "The story so far. Brace yourself."], sweet: ["Some stories are told in tiny messages."], savage: ["Every word here was your own choice."] },
    openingGroup: { funny: ["One group. Too many opinions.", "Starring everyone. Directed by nobody."], sweet: ["So many voices, one little home."], savage: ["Be honest, you muted this group."] },
    openingPartGroup: { funny: ["One group. Too many opinions.", "Starring everyone. Directed by nobody."], sweet: ["So many voices, one little home."], savage: ["Be honest, you muted this group."] },
    total: { funny: ["Novels have been written with less.", "Your keyboard would like a word."], sweet: ["That's a lot of thinking of each other."], savage: ["How many were useful? Let's not count."] },
    splitUser: { funny: ["Someone had to keep this thing alive.", "Your thumbs did the heavy lifting."], sweet: ["You kept the conversation warm."], savage: ["This was a chat, not your podcast."] },
    splitOther: { funny: ["{B} came with updates. You came with emojis.", "{B} typed. You nodded at the screen."], sweet: ["{B} always had something to tell you."], savage: ["You left the typing to the professionals."] },
    hourNight: { funny: ["The moon is basically a member of this chat.", "Tomorrow's problem, tonight's gossip."], sweet: ["The world slept, and this chat didn't."], savage: ["Your pillow has stopped expecting you."] },
    hourOther: { funny: ["You could set an alarm by this.", "The chat opens, the nonsense begins."], sweet: ["A little meeting, every single day."], savage: ["Very punctual. If only it were for work."] },
    hourWork: { funny: ["Meanwhile, the spreadsheet waited.", "Best meeting of the day, honestly."], sweet: ["A small break that made the day better."], savage: ["Your manager would love this slide."] },
    day: { funny: ["Phones got warm. Batteries gave up.", "Nobody put the phone down. Nobody."], sweet: ["A day with too much to say."], savage: ["You typed like rent was due."] },
    months: { funny: ["Different weather, same nonsense.", "A whole calendar of moods."], sweet: ["Seasons changed. This didn't."], savage: ["At least you were consistently dramatic."] },
    closing: { funny: ["That's a wrap. Somebody text first.", "Please save the drama for the sequel."], sweet: ["Thank you for all the little hellos."], savage: ["Now go outside. Then text about it."] },
    emojis: { funny: ["A full conversation, no letters needed.", "Shakespeare never had these."], sweet: ["Small faces, big feelings."], savage: ["Your keyboard has other buttons too."] },
    streak: { funny: ["Day after day after day. Respect.", "Even your alarm skips more days."], sweet: ["Every day, a little hello."], savage: ["Your plants would like this dedication."] },
    starterUser: { funny: ["You open the chat like a shop.", "Silence doesn't stand a chance with you."], sweet: ["You always find a reason to say hi."], savage: ["Somebody can't handle a quiet phone."] },
    starterOther: { funny: ["{B} breaks the silence. You break the replies.", "{B} has the first word. Always."], sweet: ["{B} keeps the door open for you."], savage: ["Waiting for a text is also a skill, you know."] },
    awards: { funny: ["Prizes nobody asked for. Well deserved.", "Please hold your applause and your voice notes."], sweet: ["A group is only as good as its people."], savage: ["You'd have won more if you replied faster."] },
  },
  hinglish: {
    opening: { funny: ["Do log, do phone, zero kaam.", "Sachchi kahani par aadharit. Afsos."], sweet: ["Chhote chhote messages, badi si kahani."], savage: ["Ye sab tumne khud likha hai, yaad rakhna."] },
    openingPart: { funny: ["Do log aur ek thaka hua keyboard.", "Ab tak ki kahani. Himmat rakhna."], sweet: ["Chhote chhote messages, badi si kahani."], savage: ["Ye sab tumne khud likha hai, yaad rakhna."] },
    openingGroup: { funny: ["Ek group, hazaar raay.", "Sab hero hain. Director koi nahi."], sweet: ["Itni awaazein, ek chhota sa ghar."], savage: ["Sach batao, ye group mute pe hai na?"] },
    openingPartGroup: { funny: ["Ek group, hazaar raay.", "Sab hero hain. Director koi nahi."], sweet: ["Itni awaazein, ek chhota sa ghar."], savage: ["Sach batao, ye group mute pe hai na?"] },
    total: { funny: ["Itne mein toh upanyas ban jaata.", "Keyboard ne chhutti maangi hai."], sweet: ["Itni baar ek doosre ko yaad kiya."], savage: ["Kaam ki baatein kitni? Rehne dete hain."] },
    splitUser: { funny: ["Kisi ko toh chat zinda rakhni thi.", "Saari mehnat tumhari ungliyon ki."], sweet: ["Baaton ki garmahat tumse thi."], savage: ["Ye chat thi, tumhara bhashan nahi."] },
    splitOther: { funny: ["{B} ki khabrein, tumhare emojis.", "{B} ne type kiya, tumne sir hilaya."], sweet: ["{B} ke paas hamesha kuch batane ko tha."], savage: ["Typing ka kaam tumne experts pe chhoda."] },
    hourNight: { funny: ["Chaand bhi is chat ka member hai.", "Kal ki tension, aaj ki gossip."], sweet: ["Duniya soti rahi, baatein chalti rahi."], savage: ["Takiye ne tumhara intezaar chhod diya hai."] },
    hourOther: { funny: ["Is time pe alarm set kar sakte ho.", "Dukaan khuli, bakwaas shuru."], sweet: ["Har din ki ek chhoti si mulaqat."], savage: ["Itne punctual kaam pe bhi ho jao."] },
    hourWork: { funny: ["Udhar Excel intezaar karti rahi.", "Din ki sabse acchi meeting yahi thi."], sweet: ["Chhota sa break, din ban gaya."], savage: ["Ye slide boss ko mat dikhana."] },
    day: { funny: ["Phone garam, battery khatam.", "Us din phone kisi ne nahi rakha."], sweet: ["Us din kehne ko bahut kuch tha."], savage: ["Aise type kiya jaise exam chal raha ho."] },
    months: { funny: ["Mausam badla, bakwaas nahi.", "Poore calendar ka drama."], sweet: ["Mausam badalte rahe, ye nahi badla."], savage: ["Drama mein toh kabhi kami nahi aayi."] },
    closing: { funny: ["Picture khatam. Ab pehle kaun text karega?", "Baaki drama agle part mein."], sweet: ["Har chhote se 'hi' ke liye shukriya."], savage: ["Ab bahar jao. Phir uske baare mein batana."] },
    emojis: { funny: ["Poori baat, bina ek akshar ke.", "Kavi log ye dekh ke ro denge."], sweet: ["Chhote chehre, badi feelings."], savage: ["Keyboard pe aur bhi buttons hain."] },
    streak: { funny: ["Roz ki haaziri, bina bahaane.", "Itna regular toh doodhwala bhi nahi."], sweet: ["Har din ek chhota sa hello."], savage: ["Itni lagan padhai mein hoti toh."] },
    starterUser: { funny: ["Chat ki dukaan roz tum kholte ho.", "Tumhare saamne khamoshi tik nahi sakti."], sweet: ["'Hi' bolne ka bahana tum dhoondh lete ho."], savage: ["Khaali phone tumse dekha nahi jaata."] },
    starterOther: { funny: ["Khamoshi {B} todte hain, reply tum.", "Pehla message? Hamesha {B} ka."], sweet: ["{B} ne baatein kabhi rukne nahi di."], savage: ["Text ka intezaar karna bhi ek kala hai."] },
    awards: { funny: ["Kisi ne maange nahi the, phir bhi mile.", "Taaliyan baad mein, voice note bhi."], sweet: ["Group toh logon se hi banta hai."], savage: ["Jaldi reply karte toh award tumhara hota."] },
  },
};
