import { createFileRoute } from '@tanstack/react-router';
import { LanguageToggle } from '../components/language';
import { ThemeToggle } from '../components/theme';
import { getContent } from '../db/content';
import { m } from '../paraglide/messages';
import { SITE_URL } from '../site';

export const Route = createFileRoute('/privacy')({
  loader: async () => ({ content: await getContent() }),
  staleTime: Infinity,
  head: () => ({
    meta: [
      { title: `${m.privacy()} · ${m.name()}` },
      { name: 'description', content: m.privacy_intro() },
    ],
    links: [{ rel: 'canonical', href: `${SITE_URL}/privacy` }],
  }),
  component: Privacy,
});

function Privacy() {
  const { locale } = Route.useRouteContext();
  const { email } = Route.useLoaderData().content[locale].profile;
  const cookies = [
    ['theme', m.cookie_theme(), m.six_months()],
    ['PARAGLIDE_LOCALE', m.cookie_language(), m.six_months()],
    ['cf_clearance', m.cookie_clearance(), m.up_to_a_year()],
  ];

  return (
    <div className='privacy'>
      <header>
        <a href='/'>← {m.go_home()}</a>
        <div className='flex items-center gap-[1.125em]'>
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main>
        <h1>{m.privacy()}</h1>
        <p>{m.privacy_intro()}</p>

        <h2>{m.privacy_who()}</h2>
        <p>
          {m.privacy_who_text({ name: m.name() })}{' '}
          <a href={`mailto:${email}`}>{email}</a>
        </p>

        <h2>{m.privacy_visit()}</h2>
        <p>{m.privacy_visit_text()}</p>
        <p>{m.privacy_logs_text()}</p>
        <p>{m.privacy_transfer_text()}</p>

        <h2>{m.privacy_mail()}</h2>
        <p>{m.privacy_mail_text()}</p>

        <h2>{m.privacy_cookies()}</h2>
        <p>{m.privacy_cookies_text()}</p>
        <dl>
          {cookies.map(([name, purpose, kept]) => (
            <div key={name}>
              <dt translate='no'>{name}</dt>
              <dd>
                {purpose} {kept}
              </dd>
            </div>
          ))}
        </dl>

        <h2>{m.privacy_rights()}</h2>
        <p>{m.privacy_rights_text()}</p>
        <p>
          {m.privacy_complaint_text()} <a href='https://www.naih.hu'>naih.hu</a>
        </p>

        <p className='updated'>{m.privacy_updated()}</p>
      </main>
    </div>
  );
}
