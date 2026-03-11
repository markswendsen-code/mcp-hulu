import { Browser, BrowserContext, Page, chromium } from "playwright";
import * as path from "path";
import * as os from "os";
import * as fs from "fs";

export interface HuluProfile {
  name: string;
  avatarUrl?: string;
  isKidsProfile?: boolean;
  id?: string;
}

export interface HuluTitle {
  id: string;
  title: string;
  type?: string;
  year?: string;
  rating?: string;
  synopsis?: string;
  genres?: string[];
  seasons?: string;
  network?: string;
  imageUrl?: string;
  href?: string;
}

export interface HuluShowDetails extends HuluTitle {
  episodes?: string;
  cast?: string[];
  creator?: string;
}

export interface HuluMovieDetails extends HuluTitle {
  duration?: string;
  cast?: string[];
  director?: string;
}

export interface AccountStatus {
  email?: string;
  plan?: string;
  nextBillingDate?: string;
  profiles?: HuluProfile[];
  status?: string;
}

const USER_DATA_DIR = path.join(os.homedir(), ".mcp-hulu-session");

export class HuluBrowser {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  private async ensureUserDataDir(): Promise<void> {
    if (!fs.existsSync(USER_DATA_DIR)) {
      fs.mkdirSync(USER_DATA_DIR, { recursive: true });
    }
  }

  async init(headless: boolean = true): Promise<void> {
    await this.ensureUserDataDir();
    this.context = await chromium.launchPersistentContext(USER_DATA_DIR, {
      headless,
      viewport: { width: 1280, height: 720 },
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      locale: "en-US",
      timezoneId: "America/New_York",
    });
    this.page = await this.context.newPage();
  }

  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
      this.page = null;
    }
  }

  private getPage(): Page {
    if (!this.page) {
      throw new Error("Browser not initialized. Call init() first.");
    }
    return this.page;
  }

  async isLoggedIn(): Promise<boolean> {
    const page = this.getPage();
    await page.goto("https://www.hulu.com/hub/home", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(2000);
    const url = page.url();
    return (
      url.includes("/hub/") ||
      url.includes("/dashboard") ||
      url.includes("/home")
    ) && !url.includes("/welcome") && !url.includes("/login");
  }

  async login(email: string, password: string): Promise<void> {
    const page = this.getPage();
    await page.goto("https://auth.hulu.com/web/login", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(2000);

    // Fill in email
    const emailInput = await page.waitForSelector(
      'input[name="email"], input[type="email"], #email',
      { timeout: 10000 }
    );
    await emailInput.fill(email);

    // Click Log In or Next button
    const nextButton = await page.$('button[data-automationid="login-button"], button[type="submit"]');
    if (nextButton) {
      await nextButton.click();
      await page.waitForTimeout(1500);
    }

    // Fill in password
    const passwordInput = await page.waitForSelector(
      'input[name="password"], input[type="password"], #password',
      { timeout: 10000 }
    );
    await passwordInput.fill(password);

    // Click submit
    const signInButton = await page.waitForSelector(
      'button[data-automationid="login-button"], button[type="submit"]',
      { timeout: 10000 }
    );
    await signInButton.click();

    // Wait for navigation
    await page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(3000);

    const url = page.url();
    if (url.includes("/login") || url.includes("/welcome")) {
      const errorEl = await page.$('[data-automationid="error-message"], .error-message, [class*="error"]');
      if (errorEl) {
        const errorText = await errorEl.textContent();
        throw new Error(`Login failed: ${errorText}`);
      }
      throw new Error("Login failed: still on login page");
    }
  }

  async getProfiles(): Promise<HuluProfile[]> {
    const page = this.getPage();
    await page.goto("https://www.hulu.com/profiles", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    const profiles: HuluProfile[] = [];

    try {
      await page.waitForSelector(
        '[data-automationid="profile-name"], .profile-name, [class*="ProfileName"], [class*="profile-name"]',
        { timeout: 10000 }
      );

      const profileData = await page.evaluate(() => {
        const results: { name: string; avatarUrl?: string; isKidsProfile?: boolean }[] = [];
        const cards = document.querySelectorAll(
          '[data-automationid="profile-card"], [class*="ProfileCard"], [class*="profile-card"], .profile-item'
        );

        cards.forEach((card) => {
          const nameEl = card.querySelector(
            '[data-automationid="profile-name"], [class*="ProfileName"], [class*="profile-name"], span, p'
          );
          const imgEl = card.querySelector('img');
          const isKids = card.querySelector('[class*="kids"], [data-kids]') !== null ||
            nameEl?.textContent?.toLowerCase().includes('kids') || false;

          if (nameEl && nameEl.textContent?.trim()) {
            results.push({
              name: nameEl.textContent.trim(),
              avatarUrl: (imgEl as HTMLImageElement)?.src || undefined,
              isKidsProfile: isKids,
            });
          }
        });

        return results;
      });

      profiles.push(...profileData);
    } catch {
      // Try alternative selectors
      const altData = await page.evaluate(() => {
        const results: { name: string }[] = [];
        const nameEls = document.querySelectorAll('[class*="name"], .profile-name');
        nameEls.forEach((el) => {
          const text = el.textContent?.trim();
          if (text && text.length > 0 && text.length < 50) {
            results.push({ name: text });
          }
        });
        return results;
      });
      profiles.push(...altData);
    }

    return profiles;
  }

  async switchProfile(profileName: string): Promise<void> {
    const page = this.getPage();
    await page.goto("https://www.hulu.com/profiles", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    const profileCards = await page.$$(
      '[data-automationid="profile-card"], [class*="ProfileCard"], [class*="profile-card"], .profile-item'
    );
    let found = false;

    for (const card of profileCards) {
      const nameEl = await card.$(
        '[data-automationid="profile-name"], [class*="ProfileName"], [class*="profile-name"], span, p'
      );
      const name = nameEl ? await nameEl.textContent() : null;
      if (name && name.trim().toLowerCase() === profileName.toLowerCase()) {
        await card.click();
        found = true;
        break;
      }
    }

    if (!found) {
      const profileEl = await page.getByText(profileName, { exact: false }).first();
      if (profileEl) {
        await profileEl.click();
      } else {
        throw new Error(`Profile "${profileName}" not found`);
      }
    }

    await page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2000);
  }

  async searchContent(query: string, type?: string): Promise<HuluTitle[]> {
    const page = this.getPage();
    const searchUrl = `https://www.hulu.com/search?q=${encodeURIComponent(query)}`;
    await page.goto(searchUrl, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(3000);

    const titles: HuluTitle[] = [];

    try {
      await page.waitForSelector(
        '[class*="SearchResult"], [class*="search-result"], [data-automationid*="search"], .search-entity-title',
        { timeout: 10000 }
      );

      const titleData = await page.evaluate((filterType) => {
        const results: { id: string; title: string; type: string; href: string; imageUrl: string }[] = [];
        const seen = new Set<string>();

        // Try multiple selectors for search results
        const cards = document.querySelectorAll(
          '[class*="SearchResult"], [class*="search-result"], [data-automationid*="result"], .search-entity-title'
        );

        const processLink = (link: Element | null, card: Element) => {
          if (!link) return;
          const href = link.getAttribute('href') || '';
          // Hulu URLs: /series/title-name/id or /movie/title-name/id or /watch/id
          const seriesMatch = href.match(/\/series\/([^/]+)\/([a-z0-9-]+)/i);
          const movieMatch = href.match(/\/movie\/([^/]+)\/([a-z0-9-]+)/i);
          const watchMatch = href.match(/\/watch\/([a-z0-9-]+)/i);

          let id = '';
          let contentType = 'unknown';

          if (seriesMatch) {
            id = seriesMatch[2];
            contentType = 'show';
          } else if (movieMatch) {
            id = movieMatch[2];
            contentType = 'movie';
          } else if (watchMatch) {
            id = watchMatch[1];
            contentType = 'content';
          }

          if (!id || seen.has(id)) return;
          if (filterType && filterType !== 'all' && !contentType.includes(filterType.toLowerCase())) return;

          seen.add(id);
          const img = card.querySelector('img');
          const titleEl = card.querySelector(
            '[class*="title"], [class*="Title"], h3, h4, p, span'
          );

          results.push({
            id,
            title: titleEl?.textContent?.trim() || img?.getAttribute('alt') || href,
            type: contentType,
            href,
            imageUrl: (img as HTMLImageElement)?.src || '',
          });
        };

        cards.forEach((card) => {
          const link = card.querySelector('a') || (card.tagName === 'A' ? card : null);
          processLink(link, card);
        });

        // Also try direct anchor tags
        if (results.length === 0) {
          document.querySelectorAll('a[href*="/series/"], a[href*="/movie/"]').forEach((link) => {
            processLink(link, link);
          });
        }

        return results;
      }, type);

      titles.push(...titleData);
    } catch {
      // Return empty if search fails
    }

    return titles;
  }

  async getShowDetails(showId: string): Promise<HuluShowDetails> {
    const page = this.getPage();
    // Try to navigate to the show page; Hulu show pages are at /series/title/id
    await page.goto(`https://www.hulu.com/series/${showId}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    // If redirected, try alternative URL
    const currentUrl = page.url();
    if (currentUrl.includes('/404') || currentUrl.includes('error')) {
      await page.goto(`https://www.hulu.com/watch/${showId}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(3000);
    }

    const details = await page.evaluate(() => {
      const titleEl = document.querySelector(
        'h1[class*="title"], h1[class*="Title"], [data-automationid="entity-title"], .entity-title h1'
      );
      const synopsisEl = document.querySelector(
        '[class*="synopsis"], [class*="Synopsis"], [data-automationid="synopsis"], .description'
      );
      const yearEl = document.querySelector(
        '[class*="year"], [class*="Year"], [data-automationid="year"]'
      );
      const ratingEl = document.querySelector(
        '[class*="rating"], [class*="Rating"], [data-automationid="rating"]'
      );
      const seasonsEl = document.querySelector(
        '[class*="season"], [class*="Season"]'
      );
      const networkEl = document.querySelector(
        '[class*="network"], [class*="Network"]'
      );
      const genreEls = document.querySelectorAll(
        '[class*="genre"], [class*="Genre"], [data-automationid*="genre"]'
      );
      const castEls = document.querySelectorAll(
        '[class*="cast"], [class*="Cast"] a, [data-automationid*="cast"] a'
      );
      const creatorEl = document.querySelector(
        '[class*="creator"], [class*="Creator"], [data-automationid*="creator"]'
      );
      const imgEl = document.querySelector(
        'img[class*="hero"], img[class*="Hero"], [class*="artwork"] img, [class*="Artwork"] img'
      );

      const genres: string[] = [];
      genreEls.forEach((el) => {
        const text = el.textContent?.trim();
        if (text) genres.push(text);
      });

      const cast: string[] = [];
      castEls.forEach((el) => {
        const text = el.textContent?.trim();
        if (text) cast.push(text);
      });

      return {
        title: titleEl?.textContent?.trim() || document.title,
        synopsis: synopsisEl?.textContent?.trim() || '',
        year: yearEl?.textContent?.trim() || '',
        rating: ratingEl?.textContent?.trim() || '',
        seasons: seasonsEl?.textContent?.trim() || '',
        network: networkEl?.textContent?.trim() || '',
        genres: genres.filter(Boolean).slice(0, 5),
        cast: cast.filter(Boolean).slice(0, 10),
        creator: creatorEl?.textContent?.trim() || '',
        imageUrl: (imgEl as HTMLImageElement)?.src || '',
      };
    });

    return {
      id: showId,
      type: 'show',
      ...details,
    };
  }

  async getMovieDetails(movieId: string): Promise<HuluMovieDetails> {
    const page = this.getPage();
    await page.goto(`https://www.hulu.com/movie/${movieId}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    const currentUrl = page.url();
    if (currentUrl.includes('/404') || currentUrl.includes('error')) {
      await page.goto(`https://www.hulu.com/watch/${movieId}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(3000);
    }

    const details = await page.evaluate(() => {
      const titleEl = document.querySelector(
        'h1[class*="title"], h1[class*="Title"], [data-automationid="entity-title"], .entity-title h1'
      );
      const synopsisEl = document.querySelector(
        '[class*="synopsis"], [class*="Synopsis"], [data-automationid="synopsis"], .description'
      );
      const yearEl = document.querySelector(
        '[class*="year"], [class*="Year"], [data-automationid="year"]'
      );
      const ratingEl = document.querySelector(
        '[class*="rating"], [class*="Rating"], [data-automationid="rating"]'
      );
      const durationEl = document.querySelector(
        '[class*="duration"], [class*="Duration"], [data-automationid="duration"], [class*="runtime"]'
      );
      const genreEls = document.querySelectorAll(
        '[class*="genre"], [class*="Genre"], [data-automationid*="genre"]'
      );
      const castEls = document.querySelectorAll(
        '[class*="cast"], [class*="Cast"] a, [data-automationid*="cast"] a'
      );
      const directorEl = document.querySelector(
        '[class*="director"], [class*="Director"], [data-automationid*="director"]'
      );
      const imgEl = document.querySelector(
        'img[class*="hero"], img[class*="Hero"], [class*="artwork"] img, [class*="Artwork"] img'
      );

      const genres: string[] = [];
      genreEls.forEach((el) => {
        const text = el.textContent?.trim();
        if (text) genres.push(text);
      });

      const cast: string[] = [];
      castEls.forEach((el) => {
        const text = el.textContent?.trim();
        if (text) cast.push(text);
      });

      return {
        title: titleEl?.textContent?.trim() || document.title,
        synopsis: synopsisEl?.textContent?.trim() || '',
        year: yearEl?.textContent?.trim() || '',
        rating: ratingEl?.textContent?.trim() || '',
        duration: durationEl?.textContent?.trim() || '',
        genres: genres.filter(Boolean).slice(0, 5),
        cast: cast.filter(Boolean).slice(0, 10),
        director: directorEl?.textContent?.trim() || '',
        imageUrl: (imgEl as HTMLImageElement)?.src || '',
      };
    });

    return {
      id: movieId,
      type: 'movie',
      ...details,
    };
  }

  async addToWatchlist(contentId: string): Promise<void> {
    const page = this.getPage();
    // Try show URL first, fallback to movie
    await page.goto(`https://www.hulu.com/series/${contentId}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    const currentUrl = page.url();
    if (currentUrl.includes('/404') || currentUrl.includes('error')) {
      await page.goto(`https://www.hulu.com/movie/${contentId}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(3000);
    }

    const addButton = await page.$(
      '[data-automationid="add-to-my-stuff"], button[aria-label*="Add to My Stuff"], button[aria-label*="watchlist"], [class*="SaveButton"], [class*="save-button"]'
    );

    if (!addButton) {
      throw new Error(`Content ${contentId} not found or add to watchlist button not available`);
    }

    const ariaLabel = await addButton.getAttribute('aria-label');
    if (ariaLabel && (ariaLabel.toLowerCase().includes('remove') || ariaLabel.toLowerCase().includes('saved'))) {
      throw new Error(`Content ${contentId} is already in your watchlist`);
    }

    await addButton.click();
    await page.waitForTimeout(1500);
  }

  async removeFromWatchlist(contentId: string): Promise<void> {
    const page = this.getPage();
    await page.goto(`https://www.hulu.com/series/${contentId}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    const currentUrl = page.url();
    if (currentUrl.includes('/404') || currentUrl.includes('error')) {
      await page.goto(`https://www.hulu.com/movie/${contentId}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(3000);
    }

    const removeButton = await page.$(
      '[data-automationid="remove-from-my-stuff"], button[aria-label*="Remove from My Stuff"], button[aria-label*="Remove from watchlist"], [class*="SaveButton"][aria-pressed="true"]'
    );

    if (!removeButton) {
      // Try a saved/added state button
      const savedButton = await page.$(
        'button[aria-label*="Saved"], button[aria-label*="Added"], [data-automationid*="saved"]'
      );
      if (!savedButton) {
        throw new Error(`Content ${contentId} not found in watchlist`);
      }
      await savedButton.click();
    } else {
      await removeButton.click();
    }

    await page.waitForTimeout(1500);
  }

  async getWatchlist(): Promise<HuluTitle[]> {
    const page = this.getPage();
    await page.goto("https://www.hulu.com/my-stuff", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    return this.extractTitlesFromPage(page, 100);
  }

  async getContinueWatching(): Promise<HuluTitle[]> {
    const page = this.getPage();
    await page.goto("https://www.hulu.com/hub/home", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    // Scroll to load content
    await page.evaluate(() => window.scrollBy(0, 300));
    await page.waitForTimeout(1000);

    const titles = await page.evaluate(() => {
      const results: { id: string; title: string; href: string; imageUrl: string; type: string }[] = [];
      const seen = new Set<string>();

      // Find "Keep Watching" or "Continue Watching" row
      const rowHeaders = document.querySelectorAll(
        '[class*="row-title"], [class*="RowTitle"], h2, h3, [class*="collection-title"]'
      );

      let continueRow: Element | null = null;
      rowHeaders.forEach((header) => {
        const text = header.textContent?.toLowerCase() || '';
        if (text.includes('keep watching') || text.includes('continue watching') || text.includes('resume')) {
          continueRow = header.closest('[class*="row"], [class*="Row"], section') || header.parentElement;
        }
      });

      const container = continueRow || document.querySelector('[data-automationid="keep-watching"]');

      if (container) {
        const links = container.querySelectorAll('a[href*="/series/"], a[href*="/movie/"], a[href*="/watch/"]');
        links.forEach((link) => {
          const href = link.getAttribute('href') || '';
          const seriesMatch = href.match(/\/series\/[^/]+\/([a-z0-9-]+)/i);
          const movieMatch = href.match(/\/movie\/[^/]+\/([a-z0-9-]+)/i);
          const watchMatch = href.match(/\/watch\/([a-z0-9-]+)/i);

          const id = seriesMatch?.[1] || movieMatch?.[1] || watchMatch?.[1] || '';
          const type = seriesMatch ? 'show' : movieMatch ? 'movie' : 'content';

          if (id && !seen.has(id)) {
            seen.add(id);
            const img = link.querySelector('img') || link.closest('[class*="card"]')?.querySelector('img');
            const titleEl = link.querySelector('[class*="title"], [class*="Title"]') ||
              link.closest('[class*="card"]')?.querySelector('[class*="title"], [class*="Title"]');

            results.push({
              id,
              title: titleEl?.textContent?.trim() || img?.getAttribute('alt') || '',
              href,
              imageUrl: (img as HTMLImageElement)?.src || '',
              type,
            });
          }
        });
      }

      return results;
    });

    return titles;
  }

  async getRecommendations(): Promise<HuluTitle[]> {
    const page = this.getPage();
    await page.goto("https://www.hulu.com/hub/home", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    // Scroll to load recommendations
    await page.evaluate(() => window.scrollBy(0, 800));
    await page.waitForTimeout(1500);

    return this.extractTitlesFromPage(page, 30);
  }

  private async extractTitlesFromPage(page: Page, limit: number = 50): Promise<HuluTitle[]> {
    return page.evaluate((maxResults) => {
      const results: { id: string; title: string; href: string; imageUrl: string; type: string }[] = [];
      const seen = new Set<string>();

      const links = document.querySelectorAll(
        'a[href*="/series/"], a[href*="/movie/"], a[href*="/watch/"]'
      );

      links.forEach((link) => {
        if (results.length >= maxResults) return;

        const href = link.getAttribute('href') || '';
        const seriesMatch = href.match(/\/series\/[^/]+\/([a-z0-9-]+)/i);
        const movieMatch = href.match(/\/movie\/[^/]+\/([a-z0-9-]+)/i);
        const watchMatch = href.match(/\/watch\/([a-z0-9-]+)/i);

        const id = seriesMatch?.[1] || movieMatch?.[1] || watchMatch?.[1] || '';
        const type = seriesMatch ? 'show' : movieMatch ? 'movie' : 'content';

        if (id && !seen.has(id)) {
          seen.add(id);
          const img = link.querySelector('img') || link.closest('[class*="card"]')?.querySelector('img');
          const titleEl = link.querySelector('[class*="title"], [class*="Title"]') ||
            link.closest('[class*="card"]')?.querySelector('[class*="title"], [class*="Title"]');

          const title = titleEl?.textContent?.trim() || img?.getAttribute('alt') || '';
          if (title) {
            results.push({ id, title, href, imageUrl: (img as HTMLImageElement)?.src || '', type });
          }
        }
      });

      return results;
    }, limit);
  }

  async manageProfiles(action: string, profileName?: string, options?: Record<string, string>): Promise<{ success: boolean; message: string; profiles?: HuluProfile[] }> {
    const page = this.getPage();

    switch (action) {
      case 'list':
        const profiles = await this.getProfiles();
        return { success: true, message: `Found ${profiles.length} profiles`, profiles };

      case 'switch':
        if (!profileName) throw new Error('Profile name required for switch action');
        await this.switchProfile(profileName);
        return { success: true, message: `Switched to profile: ${profileName}` };

      case 'add':
        if (!profileName) throw new Error('Profile name required for add action');
        await page.goto("https://www.hulu.com/profiles", { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(2000);

        const addProfileBtn = await page.$('[data-automationid="add-profile"], [class*="AddProfile"], button[aria-label*="Add"]');
        if (!addProfileBtn) throw new Error('Add profile button not found');

        await addProfileBtn.click();
        await page.waitForTimeout(1500);

        const nameInput = await page.waitForSelector('input[name="profile-name"], input[placeholder*="name"], input[type="text"]', { timeout: 8000 });
        await nameInput.fill(profileName);

        const saveBtn = await page.waitForSelector('button[type="submit"], [data-automationid="save-profile"]', { timeout: 5000 });
        await saveBtn.click();
        await page.waitForTimeout(2000);

        return { success: true, message: `Profile "${profileName}" added successfully` };

      case 'delete':
        if (!profileName) throw new Error('Profile name required for delete action');
        await page.goto("https://www.hulu.com/profiles", { waitUntil: "domcontentloaded" });
        await page.waitForTimeout(2000);

        // Find profile edit button
        const profileCards = await page.$$('[data-automationid="profile-card"], [class*="ProfileCard"]');
        let found = false;

        for (const card of profileCards) {
          const nameEl = await card.$('[data-automationid="profile-name"], [class*="ProfileName"]');
          const name = nameEl ? await nameEl.textContent() : null;

          if (name && name.trim().toLowerCase() === profileName.toLowerCase()) {
            const editBtn = await card.$('[data-automationid="edit-profile"], button[aria-label*="Edit"]');
            if (editBtn) {
              await editBtn.click();
              await page.waitForTimeout(1500);
              const deleteBtn = await page.$('[data-automationid="delete-profile"], button[aria-label*="Delete"]');
              if (deleteBtn) {
                await deleteBtn.click();
                await page.waitForTimeout(1000);
                const confirmBtn = await page.$('[data-automationid="confirm-delete"], button[aria-label*="Confirm"]');
                if (confirmBtn) await confirmBtn.click();
              }
            }
            found = true;
            break;
          }
        }

        if (!found) throw new Error(`Profile "${profileName}" not found`);
        return { success: true, message: `Profile "${profileName}" deleted successfully` };

      default:
        throw new Error(`Unknown action: ${action}. Valid actions: list, switch, add, delete`);
    }
  }

  async getAccountStatus(): Promise<AccountStatus> {
    const page = this.getPage();
    await page.goto("https://auth.hulu.com/web/account/details", {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(3000);

    const accountData = await page.evaluate(() => {
      const emailEl = document.querySelector(
        '[data-automationid="account-email"], input[name="email"], [class*="email"]'
      );
      const planEl = document.querySelector(
        '[data-automationid="plan-name"], [class*="plan"], [class*="Plan"]'
      );
      const billingEl = document.querySelector(
        '[data-automationid="next-billing"], [class*="billing"], [class*="Billing"]'
      );

      const allText = document.body.innerText;
      const emailMatch = allText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);

      return {
        email: (emailEl as HTMLInputElement)?.value || emailEl?.textContent?.trim() || emailMatch?.[0] || undefined,
        plan: planEl?.textContent?.trim() || undefined,
        nextBillingDate: billingEl?.textContent?.trim() || undefined,
      };
    });

    // Try account page if details page didn't work
    if (!accountData.email && !accountData.plan) {
      await page.goto("https://www.hulu.com/account", {
        waitUntil: "domcontentloaded",
      });
      await page.waitForTimeout(3000);

      const fallbackData = await page.evaluate(() => {
        const allText = document.body.innerText;
        const emailMatch = allText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
        const planEl = document.querySelector('[class*="plan"], [class*="Plan"], [class*="subscription"]');
        const billingEl = document.querySelector('[class*="billing"], [class*="Billing"], [class*="next-bill"]');

        return {
          email: emailMatch?.[0] || undefined,
          plan: planEl?.textContent?.trim() || undefined,
          nextBillingDate: billingEl?.textContent?.trim() || undefined,
        };
      });

      return {
        ...fallbackData,
        status: 'active',
      };
    }

    return {
      ...accountData,
      status: 'active',
    };
  }
}
