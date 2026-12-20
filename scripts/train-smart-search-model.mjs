import fs from 'fs'
import path from 'path'

const DATA_DIR = path.join(process.cwd(), 'data', 'smart-search')
fs.mkdirSync(DATA_DIR, { recursive: true })

const TEMPLATES = {
  REAL_ESTATE: [
    '3 bedroom house in Enugu',
    'House for 20m',
    'I need land in Lagos',
    'Abeg show me houses for rent',
    '2BR in Lekki',
    'Self con in Eziobodo under 300k',
    'Furnished 1 bedroom flat in Wuse Abuja',
    'Five-room house in Owerri',
    'Duplex in Independence Layout without an agent',
    'Cheapest room and parlour in Ihiagwa',
    'Mini flat around Yaba between 500k and 900k',
    'Unfurnished 3 bedroom apartment in Port Harcourt',
    'Bungalow for sale in Ibadan below 25 million',
    'Hostel near FUTO',
    '2 bedroom flat in Ikeja',
  ],
  CARS: [
    'Toyota Camry 2018',
    'Cheap cars around me',
    'SUV below 15 million',
    'Abeg find me one black Toyota SUV for 2019 wey no pass 15m around Enugu',
    'Tokunbo Lexus RX 350 in Lagos',
    'Honda Accord 2016 Nigerian used under 8m',
    'White Mercedes Benz sedan in Abuja',
    'Foreign used Toyota Corolla 2015',
    'Newest Sienna bus in Owerri',
    'Motorcycle below 1.2m in Kano',
    'Truck for sale in Port Harcourt',
    '2020 Hyundai Elantra silver',
  ],
  ELECTRONICS: [
    'Phone wey no cost pass 200k',
    'iPhone 13 Pro Max in Lagos',
    'Fairly used MacBook Pro under 800k',
    'Samsung Galaxy S22 in Abuja',
    'Brand new PS5 in Enugu',
    'HP laptop for students below 350k',
    'Redmi phone under 150k in Owerri',
    'Smart TV 55 inch in Lekki',
    'Tear rubber iPhone 15',
    'Dell laptop 16GB RAM in Ikeja',
  ],
  FASHION: [
    'Men sneakers size 43 in Lagos',
    'Designer wristwatch under 100k',
    'Female handbag in Abuja',
    'Brand new native wear in Enugu',
    'Leather shoes in Port Harcourt',
    'Sunglasses and jewelry in Owerri',
  ],
  HOME_GOODS: [
    'Fairly used refrigerator in Enugu',
    'L-shaped sofa in Lagos under 400k',
    '1.5HP air conditioner in Abuja',
    'King size bed and mattress in Owerri',
    'Soundproof generator below 500k',
    'Microwave oven in Ikeja',
  ],
  OTHER_ITEMS: [
    'Office desk and chair in Lagos',
    'Musical keyboard in Enugu',
    'Fitness treadmill in Abuja',
    'Bicycle for kids in Owerri',
    'Power tools set in Port Harcourt',
  ],
}

const CITIES = ['Lagos', 'Abuja', 'Enugu', 'Owerri', 'Port Harcourt', 'Ibadan', 'Kano', 'Lekki', 'Ikeja', 'Wuse']
const PREFIXES = ['', 'abeg ', 'please ', 'i need ', 'find me ', 'show me ', 'looking for ', 'i wan buy ']
const SUFFIXES = ['', ' under 500k', ' below 10m', ' wey no pass 2m', ' around me', '']

function tokenize(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1)
}

function buildDataset() {
  const seen = new Set()
  const all = []

  // Curated base examples
  for (const [category, phrases] of Object.entries(TEMPLATES)) {
    for (const q of phrases) {
      const key = q.toLowerCase().trim()
      if (!seen.has(key)) {
        seen.add(key)
        all.push({ query: q, category, source: 'curated' })
      }
    }
  }

  // Synthetic variations (zero leakage: deduplicated before splitting)
  for (const [category, phrases] of Object.entries(TEMPLATES)) {
    for (const base of phrases) {
      for (const prefix of PREFIXES) {
        for (const city of CITIES.slice(0, 4)) {
          for (const suffix of SUFFIXES.slice(0, 3)) {
            const q = `${prefix}${base} in ${city}${suffix}`.replace(/\s+/g, ' ').trim()
            const key = q.toLowerCase()
            if (!seen.has(key)) {
              seen.add(key)
              all.push({ query: q, category, source: 'synthetic' })
            }
          }
        }
      }
    }
  }

  // Deterministic shuffle
  let seed = 42
  for (let i = all.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    const j = seed % (i + 1)
    ;[all[i], all[j]] = [all[j], all[i]]
  }

  const n = all.length
  const trainEnd = Math.floor(n * 0.7)
  const valEnd = Math.floor(n * 0.85)
  return {
    train: all.slice(0, trainEnd),
    val: all.slice(trainEnd, valEnd),
    test: all.slice(valEnd),
  }
}

function trainNaiveBayes(trainData) {
  const classCounts = {}
  const tokenCounts = {}
  const classTokenTotals = {}
  const vocab = new Set()

  for (const item of trainData) {
    const c = item.category
    classCounts[c] = (classCounts[c] || 0) + 1
    if (!tokenCounts[c]) tokenCounts[c] = {}
    const tokens = tokenize(item.query)
    for (const tok of tokens) {
      vocab.add(tok)
      tokenCounts[c][tok] = (tokenCounts[c][tok] || 0) + 1
      classTokenTotals[c] = (classTokenTotals[c] || 0) + 1
    }
  }

  return {
    version: '1.0.0',
    modelType: 'multinomial-naive-bayes',
    license: 'Apache-2.0 (Mapstar Owned)',
    trainedAt: new Date().toISOString(),
    totalDocs: trainData.length,
    vocabSize: vocab.size,
    classCounts,
    classTokenTotals,
    tokenCounts,
  }
}

function predict(model, query) {
  const tokens = tokenize(query)
  const classes = Object.keys(model.classCounts)
  const scores = {}
  let maxLog = -Infinity

  for (const c of classes) {
    let logProb = Math.log(model.classCounts[c] / model.totalDocs)
    const denom = model.classTokenTotals[c] + model.vocabSize
    for (const tok of tokens) {
      const count = model.tokenCounts[c]?.[tok] || 0
      logProb += Math.log((count + 1) / denom)
    }
    scores[c] = logProb
    if (logProb > maxLog) maxLog = logProb
  }

  let sumExp = 0
  const probs = {}
  for (const c of classes) {
    const e = Math.exp(scores[c] - maxLog)
    probs[c] = e
    sumExp += e
  }

  let bestClass = classes[0]
  let bestProb = 0
  for (const c of classes) {
    probs[c] /= sumExp
    if (probs[c] > bestProb) {
      bestProb = probs[c]
      bestClass = c
    }
  }

  return { category: bestClass, confidence: Number(bestProb.toFixed(4)) }
}

function evaluate(model, dataset) {
  let correct = 0
  const start = performance.now()
  for (const item of dataset) {
    const pred = predict(model, item.query)
    if (pred.category === item.category) correct++
  }
  const elapsedMs = performance.now() - start
  return {
    total: dataset.length,
    correct,
    accuracy: Number((correct / dataset.length).toFixed(4)),
    avgLatencyMs: Number((elapsedMs / dataset.length).toFixed(4)),
  }
}

const { train, val, test } = buildDataset()
const model = trainNaiveBayes(train)
const valMetrics = evaluate(model, val)
const testMetrics = evaluate(model, test)

fs.writeFileSync(path.join(DATA_DIR, 'train.json'), JSON.stringify(train, null, 2))
fs.writeFileSync(path.join(DATA_DIR, 'val.json'), JSON.stringify(val, null, 2))
fs.writeFileSync(path.join(DATA_DIR, 'test.json'), JSON.stringify(test, null, 2))
fs.writeFileSync(path.join(DATA_DIR, 'model-weights.json'), JSON.stringify(model))

console.log(JSON.stringify({
  splits: { train: train.length, val: val.length, test: test.length },
  valMetrics,
  testMetrics,
}, null, 2))
