import '../src/styles/index.css';

import React from 'react';
import { ConnectionViewType } from '../src/types/ConnectionViewType';
import type { Meta, StoryFn } from '@storybook/react-vite';
import { Props, Vault } from '../src/components/Vault';

const meta: Meta = {
  title: 'Vault',
  component: Vault,
  args: { token: '' },
  argTypes: {
    children: {
      control: {
        type: 'text',
      },
    },
  },
  parameters: {
    controls: { expanded: true },
  },
};

export default meta;

// First create a vault session to get a JSON Web Token

const Template: StoryFn<Props> = (args) => (
  <Vault
    trigger={<button className="p-2 border rounded shadow">Open modal</button>}
    {...args}
    showConsumer={true}
    // unifyBaseUrl="http://localhost:3050"
  />
);

// By passing using the Args format for exported stories, you can control the props for a component for reuse in a test
// https://storybook.js.org/docs/react/workflows/unit-testing
export const Trigger = Template.bind({});
Trigger.args = { token: '' };

export const Programaticly = Template.bind({});
Programaticly.args = {
  open: true,
  onClose: () => console.log('closed'),
};

export const SingleConnection = Template.bind({});
SingleConnection.args = {
  trigger: (
    <button className="p-2 border rounded shadow">
      Open Single Connection
    </button>
  ),
  unifiedApi: 'accounting',
  serviceId: 'xero',
};

export const SettingsView = Template.bind({});
SettingsView.args = {
  trigger: (
    <button className="p-2 border rounded shadow">Open settings view</button>
  ),
  unifiedApi: 'crm',
  serviceId: 'copper',
  initialView: ConnectionViewType.Settings,
};

export const ConfigurableResourcesView = Template.bind({});
ConfigurableResourcesView.args = {
  trigger: (
    <button className="p-2 border rounded shadow">
      Open configurable resources
    </button>
  ),
  unifiedApi: 'crm',
  serviceId: 'hubspot',
  initialView: ConnectionViewType.ConfigurableResources,
};

export const CusotmMappingView = Template.bind({});
CusotmMappingView.args = {
  trigger: (
    <button className="p-2 border rounded shadow">Open custom mapping</button>
  ),
  unifiedApi: 'accounting',
  serviceId: 'quickbooks',
  initialView: ConnectionViewType.CustomMapping,
};

export const AutoStartAuthorization = Template.bind({});
AutoStartAuthorization.args = {
  trigger: (
    <button className="p-2 border rounded shadow">
      Open auto start authorization
    </button>
  ),
  unifiedApi: 'accounting',
  serviceId: 'quickbooks',
  autoStartAuthorization: true,
};

export const SingleUnifiedApi = Template.bind({});
SingleUnifiedApi.args = {
  trigger: (
    <button className="p-2 border rounded shadow">
      Open File Storage connectors
    </button>
  ),
  unifiedApi: 'file-storage',
};

export const WithConsumer = Template.bind({});
WithConsumer.args = {
  showConsumer: true,
};

export const InDutch = Template.bind({});
InDutch.args = {
  locale: 'nl',
};

export const InFrench = Template.bind({});
InFrench.args = {
  locale: 'fr',
};

export const InGerman = Template.bind({});
InGerman.args = {
  locale: 'de',
};

export const InSpanish = Template.bind({});
InSpanish.args = {
  locale: 'es',
};

export const ShowLanguageSwitch = Template.bind({});
ShowLanguageSwitch.args = {
  showLanguageSwitch: true,
  showButtonLayout: true,
};

export const ButtonLayout = Template.bind({});
ButtonLayout.args = {
  showButtonLayout: true,
  showLanguageSwitch: true,
  // unifiedApi: 'issue-tracking',
  // serviceId: 'xero',
};

export const ConsetHistory = Template.bind({});
ConsetHistory.args = {
  showButtonLayout: true,
  showLanguageSwitch: true,
  unifiedApi: 'accounting',
  serviceId: 'quickbooks',
  initialView: ConnectionViewType.ConsentHistory,
};
