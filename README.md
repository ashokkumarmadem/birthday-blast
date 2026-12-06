# Birthday Surprise Web App (React + Vite)

A modern, interactive, and beautifully animated React web application for celebrating birthdays.

## Features
- **Story Scene Navigation**: Multi-screen story layout with progress indicator bars, next/skip/back buttons, touch swipe gestures, and keyboard navigation.
- **Circular Wipe Animations**: Hardware-accelerated circular clip-path scene transitions.
- **Interactive Cake & Candles**: Blow out 5 candles one by one (mouse click or space/enter) with realistic smoke physics and sound effects. Extinguishing all candles illuminates the room and plays music.
- **Gift Box & Balloon Pop**: 3-tap gift box animation that pops open balloons containing custom birthday wishes.
- **Polaroid Deck**: Tinder-style draggable/flingable photo memories stack with fallback vector illustrations.
- **Foil Scratch Card**: Real-time canvas scratch-off coupon with percent-scratched detection and confetti celebration.
- **Cupid's Bow & Arrow Mini-Game**: Interactive archery animation shooting an arrow into an animated beating heart with cheer reactions.
- **Handwritten Letter**: Wax-sealed envelope with 3D folding opening sequence revealing a heartfelt note.
- **Fireworks Finale**: Automatic and interactive firework bursts with music replay options.
- **Synthesizer Audio (No external assets)**: Real-time procedural Web Audio API synthesis for pops, puffs, chimes, and "Happy Birthday" melody.
- **Canvas Particle Engine**: High-performance confetti, heart bursts, smoke, and firework physics.

## Getting Started

### 1. Install Dependencies
```bash
npm install
```

### 2. Start Development Server
```bash
npm run dev
```

### 3. Build for Production
```bash
npm run build
```

## Customizing Birthday Content
All recipient data, text, wishes, photos, coupon prizes, and letter paragraphs can be customized in:
📁 `src/config/birthdayData.js`

```javascript
export const BIRTHDAY = {
  name: "Superstar",
  from: "your biggest fan",
  age: 25, // set to null to omit
  wishes: ["Joy", "Big laughs", "Adventure", "Good friends", "Long naps", "More cake"],
  photos: [
    { src: "/photos/beach.jpg", caption: "Best trip" },
    { src: "", caption: "Sample illustration shown if empty" },
  ],
  prize: {
    title: "One whole day of your favourite everything",
    text: "Food, films and plans all chosen by you. I'll be paying.",
  },
  arrow: {
    title: "One shot. One heart.",
    hit: "Right in the heart.",
    line: "That's exactly what you did to me.",
  },
  letter: [
    "Happy birthday to my favourite person.",
    "Every year you get funnier, kinder and somehow more stubborn...",
  ],
};
```

## Project Structure
```
webapp/
├── index.html                  # Vite root template
├── package.json                # Project configuration & dependencies
├── vite.config.js              # Vite configuration
├── original-index.html         # Backup of the original monolithic HTML file
└── src/
    ├── main.jsx                # React root entry point
    ├── App.jsx                 # App controller & scene orchestrator
    ├── config/
    │   └── birthdayData.js     # User-customizable birthday content & constants
    ├── utils/
    │   ├── audio.js            # Web Audio API synthesizer (melodies, pops, puffs)
    │   └── fx.js               # Canvas particle physics (confetti, hearts, fireworks)
    ├── components/
    │   ├── Navigation.jsx      # Top story bars, sound toggle & bottom controls
    │   ├── FxCanvas.jsx        # Fullscreen particle canvas overlay
    │   └── scenes/
    │       ├── IntroScene.jsx      # Ambient intro room with motes
    │       ├── CakeScene.jsx       # Interactive SVG cake & candles
    │       ├── GiftScene.jsx       # 3-tap gift box & balloon pop
    │       ├── MemoriesScene.jsx   # Draggable Polaroid photo deck
    │       ├── ScratchScene.jsx    # Canvas silver foil scratch coupon
    │       ├── ArrowScene.jsx      # Bow & arrow mini-game
    │       ├── LetterScene.jsx     # Wax-sealed 3D folding envelope
    │       └── FinaleScene.jsx     # Celebratory fireworks display
    └── styles/
        └── index.css           # Global themes, animations & component styles
```
