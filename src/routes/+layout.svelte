<script lang="ts">
  import '@fontsource-variable/inter/wght.css';
  import '@fontsource-variable/noto-sans-sc/wght.css';
  import '../styles/app.css';
  import '../styles/presentation/detail-hero.css';
  import { page } from '$app/stores';
  import * as Sidebar from '$lib/components/ui/sidebar';
  import * as Tooltip from '$lib/components/ui/tooltip';
  import Navigator from '$lib/components/layout/Navigator.svelte';
  import { injectAnalytics } from '@vercel/analytics/sveltekit';
  import { getBrandIconUrl } from '$lib/data/visual-assets';
  import { localeCounterpartHref, trailingSlashHref } from '$lib/i18n/routing';
  import { m } from '$lib/paraglide/messages.js';
  import { siteName } from '$lib/site';
  import ChangelogModal from '$lib/components/layout/ChangelogModal.svelte';
  import { Toaster } from '$lib/components/ui/sonner';
  import GlobalBreadcrumb from '$lib/components/layout/GlobalBreadcrumb.svelte';
  import { ENHANCEMENT_COMPARISON_ROUTE_ID } from '$lib/domain/enhancement-comparison';
  import { resolveBreadcrumbs, type BreadcrumbData } from '$lib/breadcrumbs';
  import { onMount } from 'svelte';
  import { dev } from '$app/environment';
  import { provideTrailblazerPreference } from '$lib/client/trailblazer-preference';
  import { staticTrailblazerText, trailblazerGender } from '$lib/domain/trailblazer';

  if (!dev && !import.meta.env.VITE_HSR_CLOUDFLARE) injectAnalytics();

  export let data;
  const faviconUrl = getBrandIconUrl('train-party');
  let changelogModal: ChangelogModal;
  let appReady = false;
  const preference = provideTrailblazerPreference();
  const trailblazer = preference.state;
  onMount(() => {
    preference.mount();
    appReady = true;
  });
  // eslint-disable-next-line svelte/no-immutable-reactive-statements
  $: name = siteName();
  $: canonicalPath = trailingSlashHref($page.url.pathname);
  $: chinesePath = localeCounterpartHref(canonicalPath, 'zh-CN');
  $: englishPath = localeCounterpartHref(canonicalPath, 'en');
  $: breadcrumbData = $page.data as BreadcrumbData;
  $: breadcrumbDetail =
    breadcrumbData.detail &&
    ('id' in breadcrumbData.detail &&
    !(appReady && ($page.url.searchParams.has('uid') || $page.url.searchParams.has('build')))
      ? staticTrailblazerText(
          breadcrumbData.detail,
          trailblazerGender(breadcrumbData.detail.id) ?? $trailblazer.gender
        )
      : breadcrumbData.detail);
  $: breadcrumbs = resolveBreadcrumbs({
    routeId: $page.route.id,
    params: $page.params,
    locale: data.locale,
    data: { ...breadcrumbData, detail: breadcrumbDetail },
    status: $page.status,
    comparisonBaseForm:
      appReady &&
      $page.route.id === ENHANCEMENT_COMPARISON_ROUTE_ID &&
      $page.url.searchParams.get('enhanced') === '0'
  });
  $: pageNavHeight =
    $page.status >= 400
      ? '0px'
      : $page.route.id?.startsWith('/endgame/')
        ? 'var(--endgame-mode-nav-height)'
        : $page.route.id?.endsWith('/[id]') &&
            ['characters', 'light-cones', 'enemies'].includes($page.params.category ?? '')
          ? 'var(--section-nav-height)'
          : '0px';
</script>

<svelte:head>
  <meta property="og:site_name" content={name} />
  <meta property="og:type" content="website" />
  <link rel="canonical" href={`${data.siteUrl}${canonicalPath}`} />
  <link rel="alternate" hreflang="zh-CN" href={`${data.siteUrl}${chinesePath}`} />
  <link rel="alternate" hreflang="en" href={`${data.siteUrl}${englishPath}`} />
  <link rel="alternate" hreflang="x-default" href={`${data.siteUrl}${chinesePath}`} />
  {#if faviconUrl}<link rel="icon" type="image/png" href={faviconUrl} />{/if}
</svelte:head>

<Tooltip.Provider delayDuration={300} skipDelayDuration={300}>
  <Sidebar.Provider
    class="site-shell"
    data-app-ready={appReady}
    style={`--page-nav-height: ${pageNavHeight};`}
  >
    <Navigator
      locale={data.locale}
      siteVersion={data.siteVersion}
      onOpenChangelog={() => changelogModal?.open()}
    />
    <ChangelogModal locale={data.locale} bind:this={changelogModal} />

    <main>
      <GlobalBreadcrumb items={breadcrumbs} />
      <div class="content site-container"><slot /></div>
      <footer class="site-footer">
        <div class="site-container">
          <p>{m.footer_disclaimer()}</p>
          <p>
            {m.footer_data_source()}<a href="https://github.com/DimbreathBot/TurnBasedGameData"
              >TurnBasedGameData</a
            >{m.footer_asset_source()}
            <a href="https://github.com/Mar-7th/StarRailRes">StarRailRes</a>
            (<a href="/licenses/StarRailRes-AGPL-3.0.txt">{m.footer_license()}</a
            >){m.footer_enemy_image_source()}<a href="https://static.nanoka.cc">nanoka</a
            >{m.footer_player_data_source()}<a href="https://enka.network/">Enka.Network</a
            >{m.footer_scope_note()}
          </p>
        </div>
      </footer>
    </main>
  </Sidebar.Provider>
</Tooltip.Provider>

<Toaster
  position="top-center"
  duration={4000}
  visibleToasts={1}
  offset="calc(var(--global-sticky-top) + var(--space-6))"
  mobileOffset="calc(var(--global-sticky-top) + var(--space-4))"
  containerAriaLabel={m.training_trace_notice_title({}, { locale: data.locale })}
/>
