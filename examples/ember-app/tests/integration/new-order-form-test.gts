import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { render } from '@ember/test-helpers';
import { FormHarness, InputHarness, field, form } from '@ember-formwright/test-support';
import NewOrderForm from 'example-ember-app/components/new-order-form';

class ShipToForm extends FormHarness {
  @field(InputHarness) declare city: InputHarness;
  @field(InputHarness) declare zip: InputHarness;
}

class NewOrderFormHarness extends FormHarness {
  static override formName = 'new-order';
  @field(InputHarness) declare email: InputHarness;
  @field(InputHarness) declare note: InputHarness;
  @form(ShipToForm, 'ship-to') declare shipTo: ShipToForm;
}

module('Integration | a Formwright form with generated validators', function (hooks) {
  setupRenderingTest(hooks);

  test('a valid order shows no error', async function () {
    await render(<template><NewOrderForm /></template>);
    const order = new NewOrderFormHarness();
    await order.submit();
    await order.email.read('isInvalid').should.be.false();
    await order.note.read('isInvalid').should.be.false();
    await order.shipTo.city.read('isInvalid').should.be.false();
    await order.shipTo.zip.read('isInvalid').should.be.false();
  });

  test('a ZIP that breaks the contract pattern shows an error on that field', async function () {
    await render(<template><NewOrderForm /></template>);
    const order = new NewOrderFormHarness();
    await order.shipTo.zip.fillIn('123');
    await order.submit();
    await order.shipTo.zip.read('isInvalid').should.be.true();
    await order.shipTo.city.read('isInvalid').should.be.false();
  });

  test('a note longer than the contract maxLength shows an error', async function () {
    await render(<template><NewOrderForm /></template>);
    const order = new NewOrderFormHarness();
    await order.note.fillIn('x'.repeat(21));
    await order.submit();
    await order.note.read('isInvalid').should.be.true();
  });
});
