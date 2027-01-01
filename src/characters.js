// The people there's only one of (or who have a job worth asking about): what you can say to them, and what they say
// back. The browser puts it in the talk box (see "talking to people" in public/index.html); the lines are in the
// dialogue editor with the rest. What they tell you is true: it's how the game works, put their way.

// id: { name (null: a name of their own, by their number), job, hello: lines, asks: [[what you say, their answers], …] }
export const CHARACTERS = {
  governor: { name: 'The Governor', job: 'runs all of it', hello: ['You have one minute. My soup is getting cold.', 'Who let you in? Never mind. Speak.', 'A visitor! Do I owe you money, or do you owe me?'], asks: [
    ['Where do our taxes go?', ['Here. Where else? You are standing on them. Italian marble.', 'Factory tax, gun licences, my inspector\'s fines. It all comes to this chair. Whoever sits in it, gets it.']],
    ['Are you not afraid somebody takes your chair?', ['Let them try. I sleep with a shotgun and I wake up angry.', 'Whoever puts me in the ground sits here after me, taxes and all. That is why there are men at the gate.']],
    ['What are your guards for?', ['They stand at the gate and they carry the bunker keys. I told them not to lose any. They lost one.', 'For you. No offence.']],
    ['Any advice for a poor man?', ['Own something. A farm, a mine. Then others are the poor man.', 'Pay your tax. If the bank is empty, your factory stops. I don\'t even have to get up.']],
  ] },
  inspector: { name: 'The tax inspector', job: 'carries a very thick folder', hello: ['Name. Business. Receipts.', 'Ah. I was just reading about you.', 'Do not move anything. I am counting.'], asks: [
    ['What makes you visit somebody?', ['People who take delivery jobs and drop them. Three in one day and I put my coat on.', 'I look at factories. If there is something in there that should not be, I take it, and I write a fine.']],
    ['How big are your fines?', ['Three thousand. I find it is a number people remember.', 'Big enough to hurt, small enough to pay twice.']],
    ['How do I stay out of your folder?', ['Finish the jobs you take. Keep the back room empty. It is not difficult and nobody manages it.', 'Make bread. Nobody was ever fined for bread.']],
  ] },
  govguard: { name: null, job: 'guards the residence', hello: ['Hands where I can see them.', 'Stand there. No, there.'], asks: [
    ['What are you guarding?', ['Him. He pays on time, which makes him the only one.', 'Marble, mostly.']],
    ['What is that key on your belt?', ['Bunker key. There is a hatch in the floor of every bunker in town. That is all I know, and I know nothing.', 'You did not see a key.']],
  ] },
  guard: { name: null, job: 'guards this place', hello: ['Private property.', 'Yes? Quickly.'], asks: [
    ['Whose place is this?', ['The one who pays me. Ask in the bar, they rent out men like me.', 'Not yours.']],
    ['Has anyone come by?', ['Cats. And now you.', 'Someone looked at the lock. I looked at him. He went home.']],
  ] },
  goon: { name: null, job: 'muscle for hire', hello: ['Boss?', 'Right here.', 'Say the word.'], asks: [
    ['How is work?', ['My feet hurt and nobody has shot at me. A good day.', 'By the minute, from the bank. If it runs dry I\'m gone, nothing personal.']],
    ['How do I give you orders?', ['The crew page, with your things. Follow, wait here, go home. I do what it says.', 'Tell me to wait and I hold the spot. Tell me to follow and I follow.']],
    ['See anything?', ['Two men behind the bakery pretending to smoke.', 'Militsiya car went by twice. Slowly.']],
  ] },
  gangster: { name: null, job: 'does business outdoors', hello: ['You looking for somebody?', 'Nice jacket. Relax, I said nice.', 'Talk. Not loud.'], asks: [
    ['Are you going to rob me?', ['Not today. Today I am charming.', 'If I do, stand still for four seconds. I take a little, you keep your teeth.']],
    ['Whose cars do you take?', ['The ones with nobody near them. A lonely car is a sad thing.', 'Yours, if you leave it on the street all day.']],
    ['Where does the vodka go?', ['East. Then west, with a different label.', 'Down. There are people under this town who count in bottles.']],
  ] },
  cop: { name: null, job: 'Militsiya', hello: ['Documents. No? Then talk fast.', 'Move along. Or don\'t, it\'s quiet.', 'Citizen.'], asks: [
    ['Quiet day?', ['So far. The radio only talks about soup.', 'A man reported his car stolen. He was sitting in it.']],
    ['What gets a man arrested here?', ['Shooting, stealing, breaking doors. In that order of paperwork.', 'Being seen. No witness, no paper, no crime. I did not say that.']],
    ['I sold a car and you came running.', ['No papers, no sale. Sell what you bought or built, and we all sleep.', 'The dealer calls us before you finish the sentence.']],
    ['Can I join you?', ['Front desk at any station. There is a form. There is always a form.', 'You get a badge and a car. You also get us.']],
  ] },
  prisonGuard: { name: null, job: 'camp guard', hello: ['Back to work, zek.', 'You have a mouth? Use it for breathing.'], asks: [
    ['When do I get out?', ['When your coal is in. Or when somebody pays the warden.', 'Dig faster and you find out.']],
    ['What is for dinner?', ['The bell rings, you eat. Don\'t ask what.', 'Same as yesterday. It is the same pot.']],
  ] },
  mike: { name: 'Mike', job: 'camp guard, talks to himself', hello: ['Shh. Look at the fence while you talk to me.', 'You again. Pretend I\'m shouting at you.'], asks: [
    ['How would a man get out of here?', null], // (his own hints: the lines of `mike` in the editor)
    ['Why are you helping me?', ['I was in here myself. The other side of the same fence.', 'I\'m not. I\'m thinking out loud. It\'s a condition.']],
  ] },
  miner: { name: 'The old miner', job: 'down here since 1971', hello: ['A face! A real one. Say something, so I know.', 'Mind the rat. That\'s Sergei.', 'Who\'s there? Oh. Still you?'], asks: [
    ['How long have you been down here?', ['What year is it? No. No, don\'t tell me.', 'They said one shift. I\'m waiting for the whistle.']],
    ['What else is down here?', ['A hall that smells of oil. Don\'t go in, they shoot before they say hello.', 'A lake. And a deeper place under the lake. You\'d need a mask and a tank, and to be a fool.', 'A white bear. It can\'t see you. It can hear you, though.']],
    ['What do I do when the water comes?', ['UP! A ladder, any ladder! …Sorry. Up a ladder.', 'It rains up there, it rises down here. The oil hall stays dry, if you like being shot instead.']],
  ] },
  trader: { name: 'The trader', job: 'trench coat, no name', hello: ['You\'re blocking the light. There isn\'t much.', 'Vodka first, then friendship.', 'You didn\'t find me. Nobody finds me.'], asks: [
    ['Who are you?', ['A man with a crate. Before that I was a man with an office.', 'Ask me again for a bottle. No? Then I\'m nobody.']],
    ['Why only vodka?', ['Roubles change every year. Vodka is always vodka.', 'You can\'t clean a wound with a banknote.']],
    ['What is below us?', null], // (roughly the way on down: see wayHint in the page)
  ] },
  // One for each deep world (see depths.js): the same trade, other men.
  traderOcean: { name: 'The diver', job: 'sells things at the bottom of the sea', hello: ['Breathe. Go on, it\'s free in here. Nowhere else.', 'You\'re dripping on the stock. Everybody drips on the stock.', 'A customer with legs. It has been a while.', 'Talk slowly. My ears are still up there somewhere.'], asks: [
    ['How did you end up down here?', ['I was sent to look at a cable. I looked at it. Nobody pulled me back up.', 'The submarine stopped. I got out to see why. It did not wait.']],
    ['How do I stay alive in the water?', ['Your tank lasts two minutes if you swim like a gentleman. Race about and it is gone in one. Plan from bubble to bubble.', 'Every bright patch is air. Learn where the next one is before you leave this one.']],
    ['What swims out there?', ['Sharks, always three. And something the size of a tram that is never in a hurry. It doesn\'t have to be.', 'If you see a little lantern in the dark, it is not a lantern. I had a colleague who liked lanterns.']],
    ['Can I hide from them?', ['In the kelp. Slowly, slowly. A fast man in kelp is just a salad with noise in it.', 'Go in among the weed and creep. They look for what moves.']],
    ['Will my pistol work here?', ['Wet powder. It will go click, and then the shark goes click. Take a harpoon gun.', 'Knives work. Harpoons work. Grenades work, God forgive the fish.']],
    ['Does the ground ever move?', ['Every forty minutes or so the sea bed shakes itself like a dog. The air goes out of every pocket, and the floor opens. When I pack, you pack.', 'Fill your tank to the top when you feel the first tremble. Then keep moving, and keep off the cracks. I have known people to live.']],
    ['Can you ride anything down here?', ['A turtle. They are old, they are slow to anger, and they would sell their shell for sweet kelp. I sell sweet kelp.', 'Hold the kelp out and swim up gently. Four helpings and it follows nobody but you. On its back your air lasts longer, too.']],
    ['What is below us?', null],
  ] },
  traderJungle: { name: 'The hunter', job: 'has not been home since the expedition', hello: ['Shh. Good. Now you may speak, quietly.', 'You walk like a marching band. Sit down before you get us eaten.', 'Ah, a person. I have only talked to ferns since March.', 'Vodka? Put it down gently. Glass is loud.'], asks: [
    ['How did you end up down here?', ['The Academy sent eleven of us to count the lizards. The lizards also counted.', 'I followed a footprint. Then I understood I was standing in it.']],
    ['What about the big one?', ['The tyrannosaur sees nothing and hears everything. Walk and it turns its head. Run and it comes. Shoot, and it comes from very far.', 'When the ground jumps, stop. Stop breathing if you can manage it.']],
    ['And the small ones?', ['Raptors. Three at a time. One looks at you, so the other two don\'t have to.', 'Put your back to a rock. They hate that. It is a matter of manners.']],
    ['Can I hide?', ['The undergrowth hides you if you creep. Hurry and the leaves tell everybody.', 'Careful with fire. The bushes burn well, and then there is no hiding, there is only dinner.']],
    ['Are the ones with horns dangerous?', ['Not if you leave them alone. I have never once been killed by leaving something alone.', 'They eat grass and mind their own business. Be more like them.']],
    ['Why do you keep looking up?', ['Because of the roof. Now and then it lets go, all at once. You get half a minute, and I use all of mine.', 'If a shadow on the ground gets bigger and it isn\'t you, step out of it. That is the whole science.']],
    ['Could a man ride a raptor?', ['Once. His name was Kolya. But Kolya forgot the meat. Hold it out, walk, do not run, and feed it five times.', 'While you hold meat and walk, they think you are the waiter. Run, and you are the dish. I sell the meat.']],
    ['What is below us?', null],
  ] },
  traderLava: { name: 'The stoker', job: 'says it was colder in the boiler room', hello: ['Close the door! Ha. There is no door. I miss doors.', 'Don\'t lean on that. Or that. Don\'t lean.', 'Come in, warm up. That was a joke. I have only the one.', 'Is that vodka? Quickly, before it boils.'], asks: [
    ['How did you end up down here?', ['Thirty years I shovelled coal into a boiler. I wanted to see where the heat came from. Now I know.', 'They told me to go to hell. I am a literal man.']],
    ['How do I not burn?', ['Watch the crust. Where it is cracked it holds you about one second. Do not stop to think on it.', 'Step in the lava and you have three, four seconds. Use them to step out again.']],
    ['Why do the rivers rise?', ['The mountain breathes in, the mountain breathes out. Every couple of minutes. When it growls, get off the banks.', 'You will feel it first. Then you will hear me shouting. Believe one of us.']],
    ['What lives in this?', ['Golems. Slow as a queue, and they hit like the end of one. Just walk away from them.', 'Salamanders. They lie in the fire till you come by. Don\'t burn them, they enjoy it.']],
    ['Is your flamethrower any good?', ['On them? No. They were born in it. Save it for where it is cold.', 'It is a beautiful machine. Here it is like selling sand. But you will go further down, and then you will thank me.']],
    ['Does it ever erupt?', ['Is water wet? I hear it is. Yes. The rivers come right over the banks, and it rains stones that are on fire.', 'When I run, go uphill of every river you know. There is no uphill. So just go far.']],
    ['What are the rails for?', ['For the ore. There is no ore now, but the carts still roll. Get in, lean the way you want to go, and keep your hands inside.', 'The track goes to every camp, and right over the rivers. In a cart the lava can\'t reach you. It tries.']],
    ['What is below us?', null],
  ] },
  traderFrozen: { name: 'The sledge man', job: 'waits by a fire for the ice to melt', hello: ['Shut your mouth, you\'re letting the warm out.', 'Come to the fire. Both sides, like a cutlet.', 'You still have all your fingers. New here?', 'Pour. We talk after.'], asks: [
    ['How did you end up down here?', ['I had a sledge and nine dogs. Now I have a sledge.', 'I came to sell ice cream. I was badly advised.']],
    ['How do I stay warm?', ['From fire to fire, like a drunk from wall to wall. You have about a minute between them.', 'Buy the sheepskin. In the sheepskin you have three minutes. In that jacket you have a nice funeral.']],
    ['What is howling?', ['Ice wolves, four to a pack. They are quicker than you, so don\'t make it a race.', 'If they come, stand by something and shoot. If you run they bite what is behind you. That is you.']],
    ['Are those mammoths?', ['They are. Leave them alone and they are furniture. Don\'t, and they are a train.', 'My grandfather said they died out. My grandfather never looked down.']],
    ['Who is the Master of the Ice?', ['The biggest thing down here, and the oldest, and he does not like company. When he lifts his foot, be somewhere else.', 'He sits on a heap of gold he can\'t spend. I respect it. Bring fire, and bring friends.']],
    ['Where is his lair?', null],
    ['How bad does the weather get?', ['There is snow, and there is the white wall. It blows out every fire there is. A hot spring will keep you, or a good rock at your back.', 'Without a coat? In the white wall? I will remember you. Briefly.']],
    ['Are the mammoths dangerous?', ['To you, yes. To a man with hay, no. Six bundles, one after another, and it is yours until one of you dies.', 'Sit on a mammoth in the wind and you will feel it half as much. It is a stove with legs. It eats hay. I have hay.']],
  ] },
  katyaCell: { name: 'Katya', job: 'your sister', hello: ['You came! I knew it. I told the rat you\'d come.', 'Quiet! He walks past every few minutes.'], asks: [
    ['Are you hurt?', ['Only bored. And hungry. And furious.', 'I\'m fine. Get the door, then ask me.']],
    ['How do I open this?', ['The overseer has the key. The one in the inspector\'s coat, with the Uzi. He won\'t lend it.', 'The key is on him. He drinks when he gets hurt, so don\'t let him finish the bottle.']],
  ] },
  katyaOut: { name: 'Katya', job: 'your sister', hello: ['Keep walking, talk while you walk.', 'I\'m right behind you. I\'m always right behind you.'], asks: [
    ['Are you all right?', ['Ask me when I can see the sky.', 'I\'ve got both my boots. That\'s more than last week.']],
    ['Where now?', ['A ladder. Any one. I\'ll go up first and see you at home.', 'Up! What do you mean, where?']],
  ] },
  katya: { name: 'Katya', job: 'your sister', hello: ['There you are. Wipe your feet.', 'Tea? It\'s hot, that\'s all I promise.', 'You look terrible. Sit down.'], asks: [
    ['How are you?', ['I open the window every morning, just because I can.', 'Better. I still count doors when I come into a room.']],
    ['Do you like it here?', ['It has a ceiling and it isn\'t rock. I love it.', 'The neighbours sing. I sing louder.']],
    ['Tell me about Dad.', ['He\'d sit on his bucket by the ice and say nothing for hours. I miss the nothing.', 'He taught me to pick pockets, you know. For emergencies. Everything was an emergency.']],
    ['What should I do next?', ['Put your money in the bank before you do anything stupid. Then do the stupid thing.', 'Buy something that earns while you sleep. A farm. A flat to let.', 'Build a car. Then drive me somewhere warm.']],
  ] },
  katyaPoor: { name: 'Katya', job: 'your sister', hello: ['You\'re home. Careful, that\'s the kitchen. And the bedroom.', 'I moved the bucket. The leak moved too.'], asks: [
    ['How are you?', ['Free. Cold, but free.', 'I slept nine hours. On the floor. It was wonderful.']],
    ['Do you like it here?', ['It\'s a cupboard with a window. But it\'s our cupboard.', 'Buy us a real house. I\'ll carry the lamp.']],
    ['Tell me about Dad.', ['He\'d sit on his bucket by the ice and say nothing for hours. I miss the nothing.', 'He taught me to pick pockets, you know. For emergencies. Everything was an emergency.']],
    ['What should I do next?', ['Earn enough for a house, then bring me along. That\'s the whole plan.', 'The mine always needs hands. So does the farm. I need curtains.']],
  ] },
  oilWorker: { name: null, job: 'works the pumps', hello: ['Don\'t stop me. They count the strokes.', 'Talk to my back, he\'s watching.'], asks: [
    ['Who runs this place?', ['The overseer. He says he works for the State. He has the State\'s coat on, anyway.', 'Him, with the gun. If he and the guard were gone, we\'d all be gone too, up the ladder.']],
    ['How did you end up here?', ['I answered an advertisement. "Indoor work."', 'I asked where my wages were.']],
  ] },
  prisoner: { name: null, job: 'locked in', hello: ['Hey! Psst! Here!', 'You\'re not one of them. Are you?'], asks: [
    ['How do I let you out?', ['The overseer has the key. Only him.', 'Key, door, legs. In that order.']],
    ['What did you do?', ['I signed the wrong petition. I also wrote it.', 'I\'d like to say something heroic. I was late with a tax.']],
  ] },
  // Behind a counter: the Talk button on their sheet.
  shop: { name: null, job: 'shopkeeper', hello: ['If you\'re buying, buy. If you\'re talking, talk quietly.', 'Slow day. Go on.'], asks: [
    ['How is business?', ['Everybody looks at the sausage. Nobody buys the sausage.', 'They came in with a gun last week. For the till, not even for the bread.']],
    ['Why is everything so dear?', ['I pay what the market asks. When a thing runs out, up it goes.', 'Bake your own. Flour is cheap, and I never said so.']],
  ] },
  teller: { name: null, job: 'bank teller', hello: ['Yes? There is a queue. There is always a queue.', 'Speak into the little holes.'], asks: [
    ['Is my money safe here?', ['Safer than on you. They knock you on the head, they take what\'s in your pocket. Not what\'s in here.', 'The building gets robbed. Your account doesn\'t.']],
    ['Does it earn interest?', ['It earns not being stolen.', 'You are funny. Next.']],
  ] },
  market: { name: null, job: 'market trader', hello: ['Look with your eyes. Then with your wallet.', 'What have you heard? I pay for news. I don\'t, but tell me.'], asks: [
    ['When is a good time to sell?', ['When there\'s little of it on my table. I pay more for what I haven\'t got.', 'Not all at once. Every sack you sell me makes the next one cheaper.']],
    ['What are people making?', ['Planks into furniture, steel into parts. Each pair of hands doubles it.', 'Cars, now. Real ones, out of a shed. I sell them the glass.']],
  ] },
  factory: { name: null, job: 'factory clerk', hello: ['The machines are loud. Shout.', 'We work. You talk.'], asks: [
    ['How does this work?', ['You bring the stuff, you pay the fee, we hand you something better.', 'Raw things in, good things out. If you did it yourself you\'d keep the fee.']],
    ['How do I start my own?', ['Buy a warehouse. Machines, belts, a pallet to load and a pallet to sell from. Then never sleep.', 'Small. One saw. Everyone who starts big stops big.']],
  ] },
  junkman: { name: 'Uncle Fedya', job: 'owns the junkyard', hello: ['Mind the glass. And the dog. Mostly the dog.', 'Everything here was somebody\'s pride once.', 'Looking, or buying?'], asks: [
    ['What is a broken car good for?', ['Steel, parts, a bit of glass, and she drives again. Carry it to her and put it in with your own hands.', 'I sell her for a third. You fix her for a third. The dealer never asks what happened in between.']],
    ['How does the crusher work?', ['Straight in through the gate, stop on the plate, get out. GET OUT. Then come and pay me.', 'Your own car, or one nobody wants: scrap, glass, some parts. Anything else, I didn\'t see, and don\'t let them see either.']],
    ['Does the dog bite?', ['By day he sleeps. At night the yard is his, not mine. Bring him something to eat and he is a gentleman.', 'His name is Tuzik. He is very sorry afterwards.']],
    ['Would you buy my car?', ['If you bought her or built her. I don\'t pay like the dealer, but I don\'t look at the scratches.', 'With no papers? I have a telephone too, friend.']],
  ] },
  gunshop: { name: null, job: 'sells guns', hello: ['Don\'t point. Ask.', 'You have the look of a man who needs something loud.'], asks: [
    ['Do I need a licence?', ['It\'s in the price. The tax goes up the hill to the Governor.', 'Buy it here and it\'s registered. Find it in a ditch and it isn\'t, and the Militsiya can tell.']],
    ['What would you buy?', ['A door with a good lock. Then the shotgun.', 'Whatever I could afford bullets for.']],
  ] },
  barman: { name: null, job: 'barman', hello: ['I hear everything and I remember what I\'m paid to.', 'Sit. You\'re making the place look busy.'], asks: [
    ['Who drinks here?', ['Men who work by the minute. Pay them and they follow you about. Stop paying and they stop.', 'People with problems, and people who solve them. Same table, usually.']],
    ['Heard anything?', ['The Governor carries ten thousand on him. In cash. I don\'t know why I told you that.', 'Vodka goes down through the bunkers and doesn\'t come back up.']],
  ] },
  dealer: { name: null, job: 'car dealer', hello: ['She\'s beautiful, isn\'t she? The left side.', 'One owner. Careful. Mostly.'], asks: [
    ['Do you buy cars?', ['With papers. You bought it or you built it: we shake hands. You found it: I pick up the telephone.', 'Eighty per cent of my price. The other twenty is for the coffee.']],
    ['What is the best car?', ['The Mercedes. Or the KAMAZ, if you have friends made of steel.', 'The one that\'s still there in the morning.']],
  ] },
  warden: { name: 'The warden', job: 'runs the camp', hello: ['Visiting hours are over. They were never.', 'Speak. The boiler doesn\'t stop for you.'], asks: [
    ['How do I get someone out?', ['Coal or roubles. Everything here is coal or roubles.', 'Bail, at this window. I give you a receipt for a human being.']],
    ['What happens to the ones who run?', ['We count them in the morning. Then we get in the cars.', 'Some come back by themselves. It\'s cold out there.']],
  ] },
  station: { name: null, job: 'freight clerk', hello: ['The train is late. As always.', 'Stand behind the line. There is no line. Stand there anyway.'], asks: [
    ['When is the next train?', ['When you hear it. Then get off the tracks.', 'The timetable is on the wall. It is from 1984.']],
    ['Where does the freight go?', ['Away. They want what they want and they pay for it. The contract is on my desk.', 'Somewhere with working lifts.']],
  ] },
  smuggler: { name: null, job: 'works behind the station', hello: ['Don\'t stand like that. Stand like you\'re lost.', 'Was anyone behind you?'], asks: [
    ['What do you take?', ['What the others won\'t touch. Vodka, mixes, things without labels.', 'I never ask. You never answer. It\'s a good friendship.']],
    ['Aren\'t you afraid of the Militsiya?', ['They ride the same train. Second class.', 'I pay them more than the State does.']],
  ] },
  police: { name: null, job: 'front desk', hello: ['Name, address, complaint. In that order.', 'If you\'re confessing, take a number.'], asks: [
    ['What does an officer do all day?', ['Drives. Arrests. Fills in the form about the arrest.', 'Stops cars with a full boot. You\'d be surprised what bread weighs.']],
    ['How long do you hold people?', ['The small ones, a few minutes. The big ones go to the camp and dig.', 'Till someone pays or the clock does.']],
  ] },
};

/** For the dialogue editor: every character's lines, a kind for each thing you can ask. Ids: whoGovernor, whoGovernor1, whoGovernor2… */
export const whoKind = (id, n = 0) => `who${id[0].toUpperCase()}${id.slice(1)}${n ? 'ABCDEFGH'[n - 1] : ''}`;
export const WHO_GROUP = {
  group: 'Characters: talking to them (E)',
  kinds: Object.entries(CHARACTERS).flatMap(([id, c]) => {
    const name = c.name ?? c.job;
    return [{ id: whoKind(id), name: `${name} — first words`, lines: c.hello, long: true }, ...c.asks.map(([q, lines], i) => (lines ? { id: whoKind(id, i + 1), name: `${name} — "${q}"`, lines, long: true } : null)).filter(Boolean)];
  }),
};
/** For the browser: { id: { name, job, hello (kind), asks: [[what you say, kind (null: it knows itself)]] } }. */
export const WHO = Object.fromEntries(Object.entries(CHARACTERS).map(([id, c]) => [id, { name: c.name, job: c.job, hello: whoKind(id), asks: c.asks.map(([q, lines], i) => [q, lines ? whoKind(id, i + 1) : null]) }]));
