// Once a day: clears the counters that stop too many requests, once their time is over.
import { open, tidyLimits } from "../blog/store.mjs";

export default async (request, context) => {
  await tidyLimits(open(context));
};

export const config = { schedule: "@daily" };
