// Edit this file to change what the dashboard tracks.

// One popular direct-plan growth fund per category (AMFI scheme codes).
// Find codes at https://portal.amfiindia.com/spages/NAVAll.txt
export const FUNDS = [
  { category: "Large cap", code: 118632 }, // Nippon India Large Cap
  { category: "Flexi cap", code: 122639 }, // Parag Parikh Flexi Cap
  { category: "Mid cap", code: 118989 }, // HDFC Mid Cap
  { category: "Small cap", code: 118778 }, // Nippon India Small Cap
  { category: "ELSS (tax saver)", code: 120847 }, // Quant ELSS Tax Saver
  { category: "Nifty 50 index", code: 120716 }, // UTI Nifty 50 Index
  { category: "Aggressive hybrid", code: 119019 }, // DSP Aggressive Hybrid
  { category: "Short duration debt", code: 119016 }, // HDFC Short Term Fund
  { category: "Liquid", code: 119091 }, // HDFC Liquid Fund
];

export const COINS = [
  ["bitcoin", "BTC", "Bitcoin"],
  ["ethereum", "ETH", "Ethereum"],
  ["tether", "USDT", "Tether"],
  ["binancecoin", "BNB", "BNB"],
  ["ripple", "XRP", "XRP"],
  ["solana", "SOL", "Solana"],
  ["dogecoin", "DOGE", "Dogecoin"],
  ["cardano", "ADA", "Cardano"],
];

// Used only when the Indian retail gold/silver page can't be read, to turn a
// global spot price into an Indian estimate: spot x USD/INR x (1 + duty) x (1 + GST).
export const ESTIMATE = { importDuty: 0.06, gst: 0.03 };

export const LOAN_TYPES = [
  "Home loan",
  "Education loan",
  "Business loan",
  "Personal loan",
  "Car loan",
  "Gold loan",
  "Loan against property",
  "Fixed deposit",
];

// Loan rates move slowly; refresh at most this often (hours).
export const LOANS_MAX_AGE_HOURS = 20;
