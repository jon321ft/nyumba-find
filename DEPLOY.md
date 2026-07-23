# Nyumba Find — Deployment Guide

This guide explains how to deploy your 5 custom scrapers (Actors) to the Apify platform.

## Prerequisites

1. **Apify Account:** Create a free account at [https://console.apify.com/sign-up](https://console.apify.com/sign-up).
2. **Apify CLI:** Install the command-line tool:
   ```bash
   npm install -g apify-cli
   ```

## Deployment Steps (Repeat for each actor)

You have 5 actors located in `nyumba-find/actors/`:
- `property24`
- `buyrentkenya`
- `jumia`
- `ghetto`
- `hauzisha`

For **each** of these folders:

1. **Login to Apify CLI:**
   ```bash
   apify login
   ```

2. **Navigate to the actor folder:**
   ```bash
   cd "C:\Users\Jonnj\OneDrive\Documentos\Default Project\nyumba-find\actors\property24"
   ```

3. **Deploy to Apify:**
   ```bash
   apify push
   ```
   *Note: On your first push, it will ask for a name. Use the name defined in the `.actor/actor.json` file (e.g., `nyumbafind-property24`).*

## Connecting to Nyumba Find App

Once all 5 are pushed:

1. **Get your Actor IDs:** 
   Go to your [Apify Console](https://console.apify.com/actors) and note the ID for each (format: `your-username/nyumbafind-property24`).

2. **Update your App:**
   Open `js/scraper.js` in your project and update the `ACTORS` object with your real Actor IDs:

   ```javascript
   const ACTORS = {
     property24:   'your-username/nyumbafind-property24',
     buyrentkenya: 'your-username/nyumbafind-buyrentkenya',
     jumia:        'your-username/nyumbafind-jumia',
     ghetto:       'your-username/nyumbafind-ghetto',
     hauzisha:     'your-username/nyumbafind-hauzisha'
   };
   ```

3. **Add your API Token:**
   - Go to [Apify Settings > Integrations](https://console.apify.com/settings/integrations).
   - Copy your **Personal API Token**.
   - Paste it into your `.env` file:
     ```text
     APIFY_TOKEN=your_actual_token_here
     ```

4. **Restart your app:**
   ```bash
   npm start
   ```

Your app is now live with real scraping power!
