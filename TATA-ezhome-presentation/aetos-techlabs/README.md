# Aetos Techlabs LLP — South India Distribution Platform

## Overview

Aetos Techlabs LLP is the proposed South India (Ex-Kerala) distributor for Tata Power EZHome. This repository contains three proprietary marketing platforms built for promoting Tata Power EZHome products and Aetos Techlabs LLP's own products across Karnataka, Tamil Nadu, Telangana, Andhra Pradesh, and Puducherry.

## Platforms

### 1. WhatsApp CRM (`/whatsapp-crm`)
- **Port:** 3000
- **Purpose:** Lead management, customer communication, follow-ups, reseller assignment
- **Features:**
  - Auto-reply for new leads (Hi/Hello → welcome message)
  - Product catalog sharing
  - Lead CRUD with city/state/source tracking
  - Reseller management (Platinum/Gold/Silver/Referral tiers)
  - Installation tracking with revenue
  - Bulk WhatsApp messaging
  - Daily follow-up cron job
  - Dashboard stats

### 2. Bulk Social Media (`/bulk-social`)
- **Port:** 3001
- **Purpose:** Mass promotions across Facebook, Instagram, WhatsApp, Telegram
- **Features:**
  - Campaign management (create, schedule, send)
  - Contact management with city/state tagging
  - Bulk WhatsApp send by city filter
  - Social media posting (FB/IG)
  - Festival campaign templates (Diwali, Pongal, Ugadi)
  - Dashboard stats

### 3. Google Analytics Platform (`/ga-platform`)
- **Port:** 3002
- **Purpose:** Traffic tracking, conversion attribution, ROI measurement
- **Features:**
  - JavaScript tracking pixel (`/track.js`)
  - Event tracking (pageviews, leads, conversions)
  - City performance tracking (16 South India cities)
  - Reseller performance attribution
  - Campaign attribution
  - Revenue tracking by city

## Setup

### Prerequisites
- Node.js 18+
- npm

### Installation

```bash
# WhatsApp CRM
cd whatsapp-crm
npm install
cp .env.example .env
npm start

# Bulk Social Media
cd ../bulk-social
npm install
npm start

# Google Analytics
cd ../ga-platform
npm install
npm start
```

### Quick Start (All Platforms)
```bash
# Terminal 1
cd whatsapp-crm && npm start

# Terminal 2
cd bulk-social && npm start

# Terminal 3
cd ga-platform && npm start
```

## South India Coverage (Ex-Kerala)

| State | Cities |
|-------|--------|
| Karnataka | Bengaluru, Mysore, Hubli, Belagavi, Mangalore |
| Tamil Nadu | Chennai, Coimbatore, Madurai, Trichy, Salem |
| Telangana | Hyderabad, Warangal |
| Andhra Pradesh | Visakhapatnam, Vijayawada, Guntur, Tirupati, Kakinada |
| Puducherry | Puducherry |

## Reseller Network Targets (36 Months)

| Tier | Target | Margin |
|------|--------|--------|
| Platinum | 12 | 18-22% |
| Gold | 48 | 15-18% |
| Silver | 255 | 10-15% |
| Referral | 180 | 5-8% |
| **Total** | **495** | |

## Investment Summary

| Item | Amount |
|------|--------|
| Inventory stocking (2 months) | ₹5 Lakh |
| Platform development | ₹4 Lakh |
| Legal & GST setup | ₹2 Lakh |
| **Total Upfront** | **₹11 Lakh** |

## 3-Year Revenue Projection

| Year | Tata EZHome | Own Platforms | Combined |
|------|------------|---------------|----------|
| Year 1 | ₹1.7 Cr | ₹0.2 Cr | ₹1.9 Cr |
| Year 2 | ₹5.0 Cr | ₹0.8 Cr | ₹5.8 Cr |
| Year 3 | ₹9.9 Cr | ₹2.2 Cr | ₹12.1 Cr |
| **Total** | **₹16.6 Cr** | **₹3.2 Cr** | **₹19.8 Cr** |

## Contact

- **Entity:** Aetos Techlabs LLP
- **Product:** Tata Power EZHome — South India (Ex-Kerala) Distribution
- **Email:** ezhomesales@tatapower.com (Tata Power) / Aetos Techlabs LLP
- **Phone:** 1800-2-12345 (Tata Power Helpline)