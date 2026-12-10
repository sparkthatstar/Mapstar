# Mapstar Upgrade — Escrow State Machine

## Overview

Escrow is optional. Seller declares acceptsEscrow at listing time. Buyer can use escrow only if seller accepts. If either declines, they transact directly off-platform.

When escrow IS used, platform holds funds via Paystack and releases on mutual confirmation or after auto-release window.

## States

- PENDING_FUNDING: deal created, buyer hasn't paid
- FUNDED: Paystack confirmed payment held, inspection period begins
- RELEASED_TO_SELLER: funds transferred to seller (terminal)
- REFUNDED_TO_BUYER: funds returned to buyer (terminal)
- DISPUTED: either party opened dispute, funds held
- IN_ARBITRATION: admin investigating, timer pauses

## Transitions

- (none) -> PENDING_FUNDING: deal created with useEscrow=true, seller.acceptsEscrow=true
- PENDING_FUNDING -> FUNDED: Paystack charge.success webhook, paystackRef matches, amount matches
- PENDING_FUNDING -> cancelled: either party, within 24h, no funds yet
- FUNDED -> RELEASED_TO_SELLER: both parties confirm OR auto-release timer fires
- FUNDED -> DISPUTED: either party, within 48h of inspection completion
- DISPUTED -> IN_ARBITRATION: admin opens investigation
- IN_ARBITRATION -> RELEASED_TO_SELLER: admin rules for seller
- IN_ARBITRATION -> REFUNDED_TO_BUYER: admin rules for buyer
- IN_ARBITRATION -> REFUNDED_TO_BUYER: auto after 7 days if admin doesn't act

## Release conditions (FUNDED -> RELEASED_TO_SELLER)

1. Both parties confirm (buyer: "Inspection OK, release funds", seller: "Confirm delivery")
2. Auto-release timer: 48h after inspectionCompletedAt, if no dispute
3. Buyer silent: 72h after inspectionScheduledAt with no buyer response + seller marked complete

## Money flow

Funding:
- amount = deal.agreedPrice
- platformFee = round(agreedPrice * 0.025)   // 2.5% platform fee
- sellerPayout = agreedPrice - platformFee
- Funds sit in Mapstar Paystack balance

Release:
- Paystack Transfer API POST /transfer { amount: sellerPayout, recipient: seller.subaccountCode, reference: generated }
- On success: status = RELEASED_TO_SELLER, paystackTransferRef recorded
- On failure: status stays FUNDED, retry 3x, alert admin

Refund:
- Paystack Refund API POST /refund { reference: paystackRef, amount: amount }
- On success: status = REFUNDED_TO_BUYER, paystackRefundRef recorded

## Subaccount setup (required for escrow)

Sellers must create a Paystack subaccount once:
- Provide bankCode + accountNumber (Paystack resolve_account validates)
- Mapstar creates subaccount via POST /subaccount
- Store subaccountCode on User/Agent profile
- Sellers without subaccount cannot use escrow

## Dispute resolution

Dispute window: 48h after inspectionCompletedAt. After 48h, no disputes, only auto-release.

Dispute categories:
- Property/car doesn't match listing -> refund if accuracy issue verified via photos
- Seller didn't deliver -> refund to buyer
- Buyer took possession but won't confirm -> release to seller
- Payment fraud -> hold + escalate to Paystack chargeback
- Other -> admin discretion

Evidence: photos (up to 5), chat screenshots (auto-pulled), documents.

SLA:
- Admin must acknowledge within 24h
- Admin must resolve within 7 days of IN_ARBITRATION
- If unresolved at 7 days, default to refund buyer

Admin tools: view chat thread, deal timeline, both parties' reputation, listing vs inspection photos, partial refund, ban parties.

## Edge cases

1. Buyer card fails -> PENDING_FUNDING for 24h, then auto-cancel
2. Paystack webhook delayed -> poll GET /transaction/verify/{ref} every 5min for 1h
3. Seller bank rejects transfer -> stays FUNDED, admin notified, manual resolution
4. Buyer disputes after auto-release -> not possible via state machine, becomes Report
5. Both claim scam -> IN_ARBITRATION, admin reviews
6. Seller deletes account after funding -> funds still held, admin refunds buyer
7. Listing edited after escrow funded -> deal snapshot frozen at creation

## Locked decisions

- Platform fee: 2.5% (on top of Paystack processing fee)
- Auto-release window: 48h after inspection completion
- Dispute window: 48h after inspection completion
- Minimum deal value for escrow: 50,000 NGN
- Escrow available for both real estate and car deals
- Seller pays platform fee (deducted from payout)
- Tier-based fee discounts: Gold 10% off, Platinum 25% off platform fee
- Subaccount required for escrow (no manual bank transfers)
- Dispute SLA 7 days, defaults to refund buyer if admin doesn't act
