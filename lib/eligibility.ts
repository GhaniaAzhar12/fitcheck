/**
 * Legal eligibility to work: right to work, work authorisation, visas,
 * sponsorship, citizenship. Always a requirement (lib/extract-job.ts), and a
 * hard blocker when there's no proof (lib/rank.ts).
 */
export const ELIGIBILITY =
  /right to work|work(ing)? authori[sz]|authori[sz]ed to work|eligib\w* to work|\bvisa\b|sponsor|citizen|permit to work|work permit/i;
