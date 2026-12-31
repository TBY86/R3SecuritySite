// WHAT IS SOLD, FOR HOW MUCH, AND WHEN. The only file to change for a new price or new hours.

// false: every buy button leads to Contact instead, and no real card is charged. true: the shop sells.
// A try with Stripe's test keys works either way, but never on the public website.
export const SELLING = false;

// Prices in dollars. The browser never decides a price, and no page repeats one.
// No price, or placeholder: true, means it is not decided: that report is not sold.
// sell: false: no PDF to buy yet. The report stays free to read, and its window says so.
export const REPORTS = {
  "cloud-secrets":  { name: "Cloud secrets",  file: "cloudSecrets.pdf",  dollars: 500, sell: true },
  "pickle-rick":    { name: "Pickle Rick",    file: "pickleRick.pdf",    dollars: 500, sell: true },
  "shared-folder":  { name: "Shared folder",  file: "sharedFolder.pdf",  dollars: 500, sell: false },
  "program-lookup": { name: "Program lookup", file: "programLookup.pdf", dollars: 500, sell: false },
  "timed-jobs":     { name: "Timed jobs",     file: "timedJobs.pdf",     dollars: 500, sell: true },
  "linux-capstone": { name: "Linux capstone", file: "linuxCapstone.pdf", dollars: 500, sell: true },
};

// A report's price comes off the price of a penetration test, when the agreement for the test is signed within this many days of the payment.
// The pages say 30 in words: terms.html, parts/buy.html and the lines beside the buttons.
export const DAYS = 30;

// CLOSED HOURS. A closed day runs from sundown on the evening before it to sundown on the day itself.
// weekly: days of the week. dates: single days, such as "2027-07-04".
// No payment starts or goes through then. A report that is paid for can be downloaded at any hour.
export const CLOSED = {
  on: true,
  weekly: ["Saturday"],
  dates: [],
  latitude: 43.2342,
  longitude: -86.2484,
  zone: "America/Detroit",
};
