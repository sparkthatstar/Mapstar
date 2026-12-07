# Mapstar Upgrade — Reputation System Logic

## Core principle: reputation is earned, not declared

A user's reputation is a function of completed on-platform deals and the reviews attached to those deals. No self-declaration, no admin-granted badges, no off-platform-imported reviews count toward the score.

## Review gating rules

A review can only be created if ALL conditions are met:
1. deal.status IN (ESCROW_RELEASED, DEAL_COMPLETED)
2. deal.completedAt >= 24h ago (cooling-off)
3. deal.completedAt <= 30 days ago (review window)
4. (reviewerId, revieweeId, dealId) is unique (DB constraint)
5. Reviewer is either buyer or seller of the deal
6. Reviewee is the other party of the deal

Bidirectional: both buyer and seller can review each other. Max 2 reviews per deal. They are NOT visible to each other until BOTH submit OR 14 days pass (anti-retaliation).

## Rating dimensions (1-5 each)

- professionalism: communication, conduct, honesty
- responsiveness: reply speed, punctuality
- accuracy: did listing match reality?
- value: value for money
- overall: single overall rating (separate input, not auto-averaged)

## Reputation aggregation formulas

overallRating = AVG(overall) across VISIBLE reviews
professionalismAvg = AVG(professionalism) across VISIBLE reviews
responsivenessAvg = AVG(responsiveness) across VISIBLE reviews
accuracyAvg = AVG(accuracy) across VISIBLE reviews
valueAvg = AVG(value) across VISIBLE reviews
ratingCount = COUNT(VISIBLE reviews)
reviewCount = COUNT(all reviews including hidden)
dealCount = COUNT(completed deals)
disputeRate = COUNT(deals with dispute) / COUNT(completed deals)
escrowUsageRate = COUNT(completed deals with useEscrow=true) / COUNT(completed deals)
responseTimeMins = rolling 30-day avg of (time between incoming message and reply)

## Weighting (prevents cheap-deal farming)

weightedOverall = SUM(overall * weight) / SUM(weight)
weight = MIN(agreedPrice / 100000, 5) * (useEscrow ? 1.5 : 1.0) * (reviewerDealCount > 5 ? 1.0 : 0.5)

A 2M Naira escrow deal review counts ~15x more than a 100K non-escrow review from a new account.

## Tier system

- NEW: default, gray badge, "New member" for first 30 days or 3 deals
- BRONZE: overallRating >= 3.5 AND dealCount >= 3 AND memberSince >= 30 days
- SILVER: overallRating >= 4.0 AND dealCount >= 10 AND memberSince >= 90 days
- GOLD: overallRating >= 4.5 AND dealCount >= 25 AND memberSince >= 180 days AND disputeRate < 5% (10% off platform fees)
- PLATINUM: overallRating >= 4.7 AND dealCount >= 50 AND memberSince >= 365 days AND disputeRate < 2% AND escrowUsageRate >= 50% (25% off platform fees, top of search)

Tier demotion: instant on dispute-rate breach, delayed 7 days on rating drop.

## Anti-gaming measures

1. Transaction gating (no deal = no review)
2. Weighting by deal value
3. Reviewer reputation weighting (new accounts count 50% until 5 deals)
4. New-account rate limit (< 7 days: max 2 listings, max 1 review/week)
5. Suspicious pattern detection (5+ reviews in 24h from new accounts, review circles, clustered timestamps, first 5 deals all with new accounts) -> flagged DISPUTED
6. Bidirectional blind reveal
7. IP + device fingerprint linking (not public)
8. Photo evidence (up to 3 photos, 1.2x weight)

## Display rules

- Listing card: overallRating (1 decimal), dealCount, tier badge, "Accepts escrow" badge
- Listing detail: above + 4 dimension averages + last 5 reviews
- User profile: full breakdown, tier, dealCount, escrowUsageRate, disputeRate, member since
- Review form: reviewee tier + deal count
- Review display: reviewer tier + deal count (not name if anonymous), date, scores, text, photos, reply

## Locked decisions

- overall is separate input (not auto-computed)
- Bidirectional blind reveal (not immediate publication)
- Default isAnonymous: false (named), anonymous carries 0.7x weight
- Minimum deal value for review eligibility: any deal (no minimum)
- Tier perks include fee discounts (Gold 10%, Platinum 25%)
