import { Link } from 'react-router'
import { Page, Header, Main, Notice, PrimaryButton } from '../components/ui'

// Placeholder: the "Tap to find your name" screen comes next.
export default function Join() {
  return (
    <Page>
      <Header title="Find your name" />
      <Main className="flex flex-col gap-4">
        <Notice title="Almost ready">
          Picking your name from the trip is coming in the next update. Ask the friend who sent this link to
          check back soon.
        </Notice>
        <PrimaryButton as={Link} to="/">
          Go to my trips
        </PrimaryButton>
      </Main>
    </Page>
  )
}
