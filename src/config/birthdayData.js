export const DEFAULT_BIRTHDAY = {
  username: "superstar",
  name: "Superstar",
  from: "your biggest fan",
  age: 25,
  wishes: ["Joy", "Big laughs", "Adventure", "Good friends", "Long naps", "More cake"],
  photos: [
    { src: "", caption: "The morning that started it all" },
    { src: "", caption: "Up way past our bedtime" },
    { src: "", caption: "Best day at the beach" },
    { src: "", caption: "You, in your favourite place" },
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
    "Every year you get funnier, kinder and somehow more stubborn. I wouldn't change any of it.",
    "Thank you for every late-night talk, every terrible joke and every time you showed up without being asked.",
    "I hope this year gives you everything you've been too polite to ask for.",
  ],
  showGallery: false,
  showSpecialNote: false,
  specialNote: {
    title: "A Special Note For You",
    message: "Thank you for being the brightest part of every single day. Always keep smiling!",
  },
  showVideo: false,
  videoTitle: "A Special Video For You",
};

const STORAGE_KEY = "birthday_webapp_custom_data_v1";

export function loadBirthdayData() {
  if (typeof window === "undefined") return DEFAULT_BIRTHDAY;

  try {
    // Check URL parameters first: ?user=...&name=...&from=...&age=...
    const params = new URLSearchParams(window.location.search);
    const urlData = {};
    if (params.has("user") || params.has("username")) {
      urlData.username = (params.get("user") || params.get("username") || "").trim().toLowerCase();
    }
    if (params.has("name")) urlData.name = params.get("name");
    if (params.has("from")) urlData.from = params.get("from");
    if (params.has("age")) {
      const parsedAge = parseInt(params.get("age"), 10);
      urlData.age = isNaN(parsedAge) ? null : parsedAge;
    }
    if (params.has("prize")) {
      urlData.prize = {
        title: params.get("prize"),
        text: params.get("prizeText") || DEFAULT_BIRTHDAY.prize.text,
      };
    }
    if (params.has("wishes")) {
      try {
        urlData.wishes = JSON.parse(params.get("wishes"));
      } catch (e) {}
    }

    if (Object.keys(urlData).length > 0) {
      return { ...DEFAULT_BIRTHDAY, ...urlData };
    }

    // Next check localStorage
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return { ...DEFAULT_BIRTHDAY, ...parsed };
    }
  } catch (err) {
    console.warn("Could not load custom birthday data:", err);
  }

  return DEFAULT_BIRTHDAY;
}

export function saveBirthdayData(data) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn("Could not save custom birthday data:", err);
  }
}

export function generateShareUrl(data) {
  const url = new URL(window.location.href);
  if (data.username) {
    url.searchParams.set("user", data.username);
  }
  url.searchParams.set("name", data.name || "");
  url.searchParams.set("from", data.from || "");
  if (data.age != null) {
    url.searchParams.set("age", data.age.toString());
  } else {
    url.searchParams.delete("age");
  }
  if (data.prize?.title) {
    url.searchParams.set("prize", data.prize.title);
    url.searchParams.set("prizeText", data.prize.text || "");
  }
  return url.toString();
}

export const BIRTHDAY = loadBirthdayData();

export const SCENE_NAMES = [
  "intro",
  "cake",
  "gift",
  "memories",
  "scratch",
  "arrow",
  "letter",
  "gallery",
  "finale",
  "specialNote",
  "video"
];

export function getActiveScenes(data) {
  const scenes = [
    "intro",
    "cake",
    "gift",
    "memories",
    "scratch",
    "arrow",
    "letter",
  ];
  if (data?.showGallery) scenes.push("gallery");
  scenes.push("finale");
  if (data?.showSpecialNote) scenes.push("specialNote");
  if (data?.showVideo) scenes.push("video");
  return scenes;
}

export function getNextLabel(sceneName, data) {
  if (sceneName === "letter") {
    return data?.showGallery ? "See the gallery" : "One last thing";
  }
  if (sceneName === "gallery") {
    return "One last thing";
  }
  if (sceneName === "finale") {
    if (data?.showSpecialNote) return "One special note";
    if (data?.showVideo) return "Watch final video";
    return "Watch it again";
  }
  if (sceneName === "specialNote") {
    return data?.showVideo ? "Watch final video" : "Watch it again";
  }
  if (sceneName === "video") {
    return "Watch it again";
  }
  return NEXT_LABEL[sceneName] || "Next";
}

export const NEXT_LABEL = {
  intro: "Light the candles",
  cake: "Open your gift",
  gift: "See the memories",
  memories: "Your real present",
  scratch: "Who's that?",
  arrow: "Read your letter",
  letter: "One last thing",
  gallery: "One last thing",
  finale: "Watch it again",
  specialNote: "Watch it again",
  video: "Watch it again",
};

export const SCENE_TONES = {
  intro: "dark",
  cake: "dark",
  gift: "pink",
  memories: "teal",
  scratch: "tomato",
  arrow: "sky",
  letter: "blush",
  gallery: "teal",
  finale: "dark",
  specialNote: "pink",
  video: "dark",
};
