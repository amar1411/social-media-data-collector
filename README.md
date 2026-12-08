# Social Media Data Collector

Chrome extension that collects posts about a subject from X, YouTube, Facebook, Instagram and Google News for an exact IST date window, labels them and exports reports.

## Brief
Built to replace manual data pulling. You enter search terms and the subject's names, pick an exact date-time window (IST), and the tool scrolls each platform in your own logged-in Chrome, keeps only posts inside the window that mention the subject, labels topic and sentiment with keyword rules, and exports Excel, Word, PDF and CSV.

## Features
- Exact IST date-time window; posts without a readable time are never guessed
- Platforms: X, YouTube, Facebook, Instagram, Google News
- Subject names filter (leave empty to keep everything found)
- Topic, sentiment and claim labels from keyword rules (approximate, editable in the results list)
- Remove rows with the X button; duplicate removal; data-accounting and data-gap sheets
- Excel (11 sheets), Word, PDF and CSV export

## Installation
1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and select this folder.
4. Pin the extension and open it from the toolbar.

## Usage
1. Log in to the required platforms in Chrome yourself.
2. Enter your keywords or links (and the date range where needed).
3. Run the tool and export the results to Excel.

## Tech Stack
Chrome Extension (Manifest V3), JavaScript, HTML, CSS, SheetJS-style Excel export.

## Disclaimer
Use only on accounts you own and in line with each platform's terms of service. No login details, API keys or collected data are stored in this repository.

---
Made by Amar
