export const brandConfig = {
  name: "RK NUTRITION",
  shortName: "RK",
  logo: "/images/RK%20Nutrition%20Logo.png",
  tagline: "PREMIUM SPORTS NUTRITION • PURE FORMULATIONS • PROVEN RESULTS",
  contact: {
    brandName: "RK Nutrition",
    address: {
      line1: "A12–16, Main Patpad Ganj Industrial Area",
      city: "Delhi",
      postalCode: "110092",
      country: "India",
      full: "A12–16, Main Patpad Ganj Industrial Area, Delhi – 110092, India",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=Patparganj+Industrial+Area+Delhi+110092",
    },
    phones: [
      { number: "8630663134", display: "+91 86306 63134", tel: "+918630663134", label: "Customer Care & WhatsApp", primary: true },
      { number: "8266821388", display: "+91 82668 21388", tel: "+918266821388", label: "Support Desk" },
      { number: "7452013333", display: "+91 74520 13333", tel: "+917452013333", label: "Direct Support Desk", secondary: true },
    ],
    primaryPhone: "+91 86306 63134",
    primaryPhoneRaw: "8630663134",
    primaryPhoneTel: "+918630663134",
    secondaryPhone: "+91 74520 13333",
    secondaryPhoneRaw: "7452013333",
    secondaryPhoneTel: "+917452013333",
    whatsapp: {
      number: "8630663134",
      display: "+91 86306 63134",
      chatUrl: "https://wa.me/918630663134",
      getChatUrl: (message) => message ? `https://wa.me/918630663134?text=${encodeURIComponent(message)}` : 'https://wa.me/918630663134',
    },
    email: "Kuldeeprajput5262@gmail.com",
    mailto: "mailto:Kuldeeprajput5262@gmail.com",
    website: "https://www.rknutrition.com",
    workingHours: "Monday – Saturday: 9:00 AM – 7:00 PM IST",
    responseTime: "2-4 business hours",
  },
  colors: {
    black: "#111111",
    offWhite: "#F5F4F2",
    boldRed: "#C8202B",
    darkGrey: "#1A1A1A",
  },
  announcement: {
    enabled: true,
    text: "OFFICIAL LAUNCH • 10% OFF ORDERS ABOVE ₹1,999 WITH CODE RKLAUNCH10 • FREE NATIONWIDE SHIPPING",
    linkText: "SHOP NOW",
    linkHref: "/products",
  },
  navigation: {
    links: [
      { label: "Home", href: "/" },
      { label: "Products", href: "/products" },
      { label: "Categories", href: "/categories" },
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
    ],
  },
  hero: {
    badge: "RK NUTRITION / DAILY ESSENTIALS",
    headingLine1: "TRAIN HARD.",
    headingLine2: "RECOVER",
    headingLine3: "CLEAN.",
    subtext: "Honest sports nutrition with clear labels and everyday essentials to support your training and daily routine.",
    primaryCta: {
      text: "SHOP SUPPLEMENTS",
      href: "/products",
    },
    secondaryCta: {
      text: "EXPLORE THE RANGE",
      href: "/categories",
    },
    supportingLabel: "BUILT FOR YOUR ROUTINE."
  },
  intro: {
    label: "HOW WE DO IT",
    headingLine1: "HONEST SPORTS NUTRITION.",
    headingLine2: "NO SHORTCUTS.",
    bodyP1: "At RK Nutrition, we keep things simple. Whether your goal is muscle recovery, hitting your daily protein target, or staying consistent in the gym, our supplements focus on quality ingredients without unnecessary extras.",
    bodyP2: "Every tub comes with clear ingredient amounts, clean whey protein, and straightforward serving sizes without hidden proprietary blends. Real nutrition that fits alongside your everyday meals.",
    taglineEmphasis: "CLEAN INGREDIENTS • CLEAR LABELS • NO HYPE",
  },
  categories: [
    {
      id: "protein",
      code: "01",
      title: "Protein",
      tagline: "Daily Muscle Recovery",
      description: "Clean whey protein delivering 24g-27g protein per scoop to help you hit your daily protein goal and recover after training.",
      accent: "Daily Essential",
      features: [
        "27g protein per serving",
        "Whey isolate & concentrate options",
        "Low lactose and easy to mix"
      ],
    },
    {
      id: "mass-gainer",
      code: "02",
      title: "Mass Gainer",
      tagline: "Clean Calories & Weight Gain",
      description: "Balanced complex carbs and multi-source protein for lifters and hardgainers who need extra daily calories.",
      accent: "Calorie Support",
      features: [
        "Complex carbs from milled oats & sweet potato",
        "32g protein per serving",
        "No excessive added sugar"
      ],
    },
    {
      id: "pre-workout",
      code: "03",
      title: "Pre-Workout",
      tagline: "Focus & Gym Energy",
      description: "Clear pre-workout support with well-known ingredients for focus, endurance, and steady energy before heavy sessions.",
      accent: "Workout Energy",
      features: [
        "6,000mg L-Citrulline Malate per serving",
        "Caffeine & Beta-Alanine for focus and stamina",
        "Full ingredient amounts on the label"
      ],
    },
    {
      id: "creatine",
      code: "04",
      title: "Creatine",
      tagline: "Strength & Gym Output",
      description: "Pure micronized creatine monohydrate to support daily strength, power, and heavy lifting sessions.",
      accent: "Daily Strength",
      features: [
        "100% micronized creatine monohydrate (200 mesh)",
        "Supports strength and training output",
        "Unflavored and easy to mix in any drink"
      ],
    },
  ],
  visualFeature: {
    badge: "OUR PROMISE",
    line1: "CLEAN LABELS.",
    line2: "NO GUESSWORK.",
    subtext: "Every batch is packed with quality raw ingredients. No hidden blends, no unnecessary fillers, and clear serving details.",
  },
  values: [
    {
      number: "01",
      title: "Clear Labels",
      subheading: "Full Ingredient List",
      description: "Every ingredient and exact serving amount is printed clearly on the pack. No hidden proprietary blends.",
    },
    {
      number: "02",
      title: "Smooth Mixing",
      subheading: "Easy Daily Digestion",
      description: "We source clean whey and fine-ground creatine so your shakes mix smoothly without feeling heavy.",
    },
    {
      number: "03",
      title: "Honest Dosing",
      subheading: "Built For Daily Use",
      description: "Practical serving sizes that support your daily diet, workout recovery, and long-term consistency.",
    },
  ],
  footer: {
    description: "RK Nutrition offers straightforward sports supplements for people who train. Built around clear labels, easy digestion, and honest everyday nutrition.",
    copyrightYear: new Date().getFullYear(),
  },
};
