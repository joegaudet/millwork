// A Formwright form over a generated Millwork shape, checked by the generated validators.
// The shapes, the enum and the validators come from `pnpm codegen` (api/shop.openapi.yaml).
import Component from '@glimmer/component';
import { Button } from '@ember-joinery/ember';
import { Form } from '@ember-formwright/ember';
import { NewOrder } from 'example-ember-app/generated/structures';
import { registerContract } from 'example-ember-app/generated/register';
import { validators } from 'example-ember-app/generated/validators';

registerContract();

export default class NewOrderForm extends Component {
  order = NewOrder.fromRaw({
    email: 'ada@example.com',
    priority: 'normal',
    shipTo: { city: 'Toronto', zip: '90210' },
  });

  <template>
    <Form @model={{this.order}} @name="new-order" @validator={{validators.NewOrder}} as |f|>
      <f.Field @for="email" @label="Email" />
      <f.Field @for="note" @label="Note" />
      <f.Form @model={{this.order.shipTo}} @name="ship-to" @validator={{validators.ShipTo}} as |s|>
        <s.Field @for="city" @label="City" />
        <s.Field @for="zip" @label="ZIP" />
      </f.Form>
      <Button type="submit">Place order</Button>
    </Form>
  </template>
}
