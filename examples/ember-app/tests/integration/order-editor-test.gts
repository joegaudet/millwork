import { module, test } from 'qunit';
import { setupRenderingTest } from 'ember-qunit';
import { render, settled } from '@ember/test-helpers';
import { ember } from '@harnessed-ts/ember';
import { Money } from '@millwork-ts/core';
import { Bank, Card } from 'example-ember-app/shapes';
import { checkout } from '@millwork-ts/warp-drive';
import AddressLine from 'example-ember-app/components/address-line';
import KeptAddress from 'example-ember-app/components/kept-address';
import OrderEditor from 'example-ember-app/components/order-editor';
import { INVOICE, ORDER } from 'example-ember-app/data';
import type { Invoice, Order } from 'example-ember-app/schemas';
import type Store from 'example-ember-app/services/store';
import {
  InvoiceHarness,
  ItemHarness,
  KeptAddressHarness,
  OrderEditorHarness,
  PaymentHarness,
  RemoteInvoiceHarness,
} from 'example-ember-app/tests/harnesses/order';

const paymentText = (payment: Card | Bank | undefined) =>
  payment instanceof Card ? payment.last4 : payment?.iban;

module('Integration | reactivity of shapes and values', function (hooks) {
  setupRenderingTest(hooks);

  function store(owner: { lookup(name: string): unknown }) {
    return owner.lookup('service:store') as Store;
  }

  test('the template reads a value and a shape from the record', async function () {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    const editor = new OrderEditorHarness(ember());
    await editor.total().should.equal('19.99');
    await editor.city().should.equal('Toronto');
    await editor.address().should.equal('Toronto M5V');
    await editor.changed().should.equal('- -');
  });

  test('a value write (record.total) updates the DOM', async function () {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    const editor = new OrderEditorHarness(ember());
    await editor.raiseTotal();
    await editor.total().should.equal('42.00');
    await editor.changed().should.equal('- record');
  });

  test('a shape write updates the DOM, also in a child component that gets the shape', async function () {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    const editor = new OrderEditorHarness(ember());
    await editor.moveToOttawa();
    await editor.city().should.equal('Ottawa');
    await editor.address().should.equal('Ottawa M5V');
    await editor.changed().should.equal('address record');
  });

  test('a shape that a component keeps in a field renders again after a write', async function () {
    const order = store(this.owner).push<Order>(ORDER);
    const address = order.shipTo;
    await render(<template><KeptAddress @address={{address}} /></template>);
    const kept = new KeptAddressHarness(ember());
    await kept.text().should.equal('Toronto');
    address.city = 'Ottawa';
    await settled();
    await kept.text().should.equal('Ottawa');
    order.rollbackAttributes();
    await settled();
    await kept.text().should.equal('Toronto');
  });

  test('rollback of one path, and of the record, updates the DOM', async function () {
    const order = store(this.owner).push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    const editor = new OrderEditorHarness(ember());
    await editor.moveToOttawa();
    await editor.revertCity();
    await editor.city().should.equal('Toronto');
    await editor.changed().should.equal('- -');

    await editor.moveToOttawa();
    await editor.raiseTotal();
    await editor.revertAll();
    await editor.total().should.equal('19.99');
    await editor.address().should.equal('Toronto M5V');
    await editor.changed().should.equal('- -');
  });

  test('a push from the server updates the DOM', async function () {
    const s = store(this.owner);
    const order = s.push<Order>(ORDER);
    await render(<template><OrderEditor @order={{order}} /></template>);
    const editor = new OrderEditorHarness(ember());
    s.push({
      data: {
        type: 'order',
        id: '1',
        attributes: {
          total: { amount: '7.50', currency: 'USD' },
          shipTo: { city: 'Halifax', zip: 'B3H' },
        },
      },
    });
    await settled();
    await editor.total().should.equal('7.50');
    await editor.address().should.equal('Halifax B3H');
  });

  test('Polaris: an edit on the checkout copy updates the DOM', async function () {
    const invoice = store(this.owner).push<Invoice>(INVOICE);
    const editable = await checkout(invoice);
    await render(
      <template>
        <p data-test-invoice>{{editable.total.currency}} <AddressLine @address={{editable.billTo}} /></p>
        <p data-test-remote><AddressLine @address={{invoice.billTo}} /></p>
      </template>,
    );
    await new InvoiceHarness(ember()).text().should.equal('CAD Montreal H2X');
    editable.billTo.city = 'Quebec';
    editable.total = Money.fromDecimal('5.00', 'EUR');
    await settled();
    await new InvoiceHarness(ember()).text().should.equal('EUR Quebec H2X');
    // The immutable record keeps the remote state.
    await new RemoteInvoiceHarness(ember()).text().should.equal('Montreal H2X');
    editable.billTo.rollback();
    await settled();
    await new InvoiceHarness(ember()).text().should.equal('EUR Montreal H2X');
  });

  test('a shape array renders again after add, remove, a member edit and rollback', async function () {
    const order = store(this.owner).push<Order>(ORDER);
    await render(
      <template>
        <ul>{{#each order.items as |item|}}<li data-test-item>{{item.sku}}{{item.qty}}</li>{{/each}}</ul>
      </template>,
    );
    const items = () => new ItemHarness(ember()).map((item) => item.text());
    await items().should.eql(['a1', 'b2']);
    order.items.add({ sku: 'c', qty: 3 });
    order.items.remove('a');
    order.items[0]!.qty = 5;
    await settled();
    await items().should.eql(['b5', 'c3']);
    order.items.rollback();
    await settled();
    await items().should.eql(['a1', 'b2']);
  });

  test('a whole-object write to a polymorphic shape renders the new class', async function (assert) {
    const order = store(this.owner).push<Order>(ORDER);
    await render(
      <template>
        <p data-test-payment>{{paymentText order.payment}}</p>
      </template>,
    );
    const payment = new PaymentHarness(ember());
    await payment.text().should.equal('4242');
    order.payment = new Bank({ iban: 'DE89' });
    await settled();
    await payment.text().should.equal('DE89');
    assert.true(order.hasDirtyAttributes);
  });

  test('the app gets a legacy @attr transform for each core codec (app-js)', function (assert) {
    const transform = this.owner.lookup('transform:money') as {
      deserialize(raw: unknown, options: object): Money | undefined;
    };
    const money = transform.deserialize({ amount: '1.50', currency: 'USD' }, { wire: 'decimal' });
    assert.strictEqual(money?.toDecimalString(), '1.50');
  });
});
