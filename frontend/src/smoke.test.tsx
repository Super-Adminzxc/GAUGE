// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { SessionProvider } from './auth/SessionContext';
import { AppStoreProvider } from './store/AppStore';
import { AppShell } from './app/AppShell';
import { Overview } from './app/pages/Overview';
import { Findings } from './app/pages/Findings';
import { Verification } from './app/pages/Verification';
import { Remediation } from './app/pages/Remediation';
import { Analytics } from './app/pages/Analytics';
import { Assessments } from './app/pages/Assessments';
import { Targets } from './app/pages/Targets';
import { Recon } from './app/pages/Recon';
import { Scans } from './app/pages/Scans';
import { Checklists } from './app/pages/Checklists';
import { Analysis } from './app/pages/Analysis';
import { Reports } from './app/pages/Reports';
import { Activity } from './app/pages/Activity';
import { Users } from './app/pages/Users';
import { Tools } from './app/pages/Tools';
import { Settings } from './app/pages/Settings';
import { AssessmentDetail } from './app/pages/AssessmentDetail';

function renderPage(ui: React.ReactNode, route = '/app/overview') {
  return render(
    <SessionProvider>
      <AppStoreProvider>
        <MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>
      </AppStoreProvider>
    </SessionProvider>,
  );
}

const PAGES: [string, React.ReactNode][] = [
  ['Overview', <Overview key="o" />],
  ['Analytics', <Analytics key="a" />],
  ['Assessments', <Assessments key="as" />],
  ['Targets', <Targets key="t" />],
  ['Recon', <Recon key="r" />],
  ['Scans', <Scans key="s" />],
  ['Checklists', <Checklists key="c" />],
  ['Findings', <Findings key="f" />],
  ['Analysis', <Analysis key="ai" />],
  ['Verification', <Verification key="v" />],
  ['Remediation', <Remediation key="rem" />],
  ['Reports', <Reports key="rep" />],
  ['Activity', <Activity key="act" />],
  ['Users', <Users key="u" />],
  ['Tools', <Tools key="to" />],
  ['Settings', <Settings key="set" />],
];

describe('smoke', () => {
  it('AppShell shell renders', () => {
    const { container } = renderPage(
      <AppShell />,
      '/app/overview',
    );
    expect(container.textContent).toBeTruthy();
  });

  for (const [name, ui] of PAGES) {
    it(`${name} renders without throwing`, () => {
      const { container } = renderPage(ui);
      expect(container.textContent).toBeTruthy();
    });
  }

  it('AssessmentDetail renders for A-001', () => {
    const { container } = renderPage(<AssessmentDetail />, '/app/assessments/A-001');
    expect(container.textContent).toContain('Assessment');
  });
});
