export interface NigeriaState {
  name: string
  center: [number, number]
}

export const NIGERIA_STATES: NigeriaState[] = [
  { name: 'Abia', center: [5.4527, 7.5248] },
  { name: 'Adamawa', center: [9.3265, 12.3984] },
  { name: 'Akwa Ibom', center: [5.0077, 7.8536] },
  { name: 'Anambra', center: [6.2209, 7.067] },
  { name: 'Bauchi', center: [10.3158, 9.8442] },
  { name: 'Bayelsa', center: [4.9267, 6.2676] },
  { name: 'Benue', center: [7.7336, 8.5214] },
  { name: 'Borno', center: [11.8333, 13.15] },
  { name: 'Cross River', center: [4.9757, 8.3417] },
  { name: 'Delta', center: [5.516, 5.75] },
  { name: 'Ebonyi', center: [6.3249, 8.1137] },
  { name: 'Edo', center: [6.335, 5.6037] },
  { name: 'Ekiti', center: [7.6211, 5.2215] },
  { name: 'Enugu', center: [6.454, 7.516] },
  { name: 'FCT Abuja', center: [9.0765, 7.3986] },
  { name: 'Gombe', center: [10.2897, 11.1673] },
  { name: 'Imo', center: [5.497, 7.025] },
  { name: 'Jigawa', center: [11.7562, 9.3389] },
  { name: 'Kaduna', center: [10.5105, 7.4165] },
  { name: 'Kano', center: [12.0022, 8.592] },
  { name: 'Katsina', center: [12.9908, 7.6018] },
  { name: 'Kebbi', center: [12.4539, 4.1975] },
  { name: 'Kogi', center: [7.8023, 6.7333] },
  { name: 'Kwara', center: [8.4966, 4.5421] },
  { name: 'Lagos', center: [6.5244, 3.3792] },
  { name: 'Nasarawa', center: [8.4906, 8.5153] },
  { name: 'Niger', center: [9.6152, 6.5478] },
  { name: 'Ogun', center: [7.1475, 3.3619] },
  { name: 'Ondo', center: [7.2571, 5.2058] },
  { name: 'Osun', center: [7.7827, 4.5418] },
  { name: 'Oyo', center: [7.3775, 3.947] },
  { name: 'Plateau', center: [9.8965, 8.8583] },
  { name: 'Rivers', center: [4.8156, 7.0498] },
  { name: 'Sokoto', center: [13.0059, 5.2476] },
  { name: 'Taraba', center: [8.8937, 11.3596] },
  { name: 'Yobe', center: [11.747, 11.9661] },
  { name: 'Zamfara', center: [12.1628, 6.6614] },
]

export function getStateCenter(stateName?: string | null): [number, number] {
  if (!stateName) return [9.0765, 7.3986]
  const found = NIGERIA_STATES.find(
    (s) => s.name.toLowerCase() === stateName.trim().toLowerCase()
  )
  return found ? found.center : [9.0765, 7.3986]
}
