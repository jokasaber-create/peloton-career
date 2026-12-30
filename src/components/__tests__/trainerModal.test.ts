import { expect, it } from 'vitest';
import { errorText, noBluetoothText } from '../TrainerModal';

it('tells a rider what to do when the trainer does not connect', () => {
  expect(errorText(new Error('User cancelled the requestDevice() chooser.'))).toMatch(/Nothing was picked.*pedal/);
  expect(errorText(new Error('Bluetooth adapter not available.'))).toMatch(/Turn it on/);
  expect(errorText(new Error('GATT Server is disconnected. Cannot retrieve services.'))).not.toMatch(/GATT/);
});

it('does not send an iPhone rider to another browser that cannot do it either', () => {
  expect(noBluetoothText('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) CriOS/130')).toMatch(/computer/);
  expect(noBluetoothText('Mozilla/5.0 (X11; Linux x86_64) Firefox/140')).toMatch(/Chrome or Edge/);
});
