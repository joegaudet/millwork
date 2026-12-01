import Component from '@glimmer/component';
import type Owner from '@ember/owner';
import type { Address } from 'example-ember-app/shapes';

// Keeps the shape in a class field, so no template argument reads the record field again.
// The shape must still make the template render again after a write.
export default class KeptAddress extends Component<{ Args: { address: Address } }> {
  address: Address;

  constructor(owner: Owner, args: { address: Address }) {
    super(owner, args);
    this.address = args.address;
  }

  <template><span data-test-kept>{{this.address.city}}</span></template>
}
