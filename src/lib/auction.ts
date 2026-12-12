export interface VehicleBid {
  id: string
  bidderId: string
  bidderName: string
  amount: number
  createdAt: string
}

export function isVehicleAuction(details?: Record<string, any> | null): boolean {
  return Boolean(details && details.saleType === 'AUCTION')
}

export function getAuctionMinimumBid(details?: Record<string, any> | null): number {
  if (!details) return 0
  const startingBid = Number(details.startingBid) || 0
  const currentBid = Number(details.currentBid) || 0
  const bidCount = Number(details.bidCount) || 0
  const bidIncrement = Math.max(1000, Number(details.bidIncrement) || 50000)
  if (bidCount === 0 || currentBid < startingBid) {
    return startingBid
  }
  return currentBid + bidIncrement
}

export function isAuctionEnded(details?: Record<string, any> | null, nowMs: number = Date.now()): boolean {
  if (!details?.auctionEndsAt) return false
  const endsAt = new Date(details.auctionEndsAt).getTime()
  if (Number.isNaN(endsAt)) return false
  return endsAt <= nowMs
}

export function formatAuctionTimeLeft(auctionEndsAt?: string | null, nowMs: number = Date.now()): string {
  if (!auctionEndsAt) return 'No end date'
  const endsAt = new Date(auctionEndsAt).getTime()
  if (Number.isNaN(endsAt)) return 'Invalid date'
  const diff = endsAt - nowMs
  if (diff <= 0) return 'Auction ended'

  const totalMinutes = Math.floor(diff / 60000)
  const days = Math.floor(totalMinutes / (60 * 24))
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60)
  const minutes = totalMinutes % 60

  if (days > 0) return `${days}d ${hours}h left`
  if (hours > 0) return `${hours}h ${minutes}m left`
  return `${Math.max(1, minutes)}m left`
}
