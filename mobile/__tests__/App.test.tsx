import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import App from '../App';

test('renders the auth shell after empty session bootstrap', async () => {
  const { getByTestId } = await render(<App />);
  await waitFor(() => {
    expect(getByTestId('signin-screen')).toBeTruthy();
  });
});
