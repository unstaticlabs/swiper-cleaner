import { memo } from 'react';
import { Image, Linking, Text, TouchableOpacity, View } from 'react-native';
import { cardStyles } from '../styles/card.styles';
import type { Author, EmbeddedPost, Post } from '../types/post';

const DATE_FORMAT = {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
} as const;

const Images = ({ images }: { images: string[] }) =>
  images[0] ? (
    <View style={cardStyles.imageContainer}>
      <Image source={{ uri: images[0] }} style={cardStyles.postImage} resizeMode="cover" />
      {images.length > 1 && (
        <View style={cardStyles.mediaCounter}>
          <Text style={cardStyles.mediaCounterText}>+{images.length - 1}</Text>
        </View>
      )}
    </View>
  ) : null;

const EmbeddedAuthor = ({ author }: { author: Author }) => (
  <View style={cardStyles.quoteAuthorContainer}>
    <Image source={{ uri: author.avatar }} style={cardStyles.quoteAuthorAvatar} />
    <View style={cardStyles.quoteAuthorInfo}>
      {!!author.name && (
        <Text style={cardStyles.quoteDisplayName} numberOfLines={1}>
          {author.name}
        </Text>
      )}
      <Text style={cardStyles.quoteHandle} numberOfLines={1}>
        @{author.handle}
      </Text>
    </View>
  </View>
);

const Embedded = ({ post }: { post: EmbeddedPost }) => (
  <View style={cardStyles.quoteContainer}>
    <EmbeddedAuthor author={post.author} />
    {!!post.text && <Text style={cardStyles.quoteText}>{post.text}</Text>}
    <Images images={post.images} />
    {post.embedded && <Embedded post={post.embedded} />}
  </View>
);

export const PostCard = memo(({ post }: { post: Post }) => (
  <View style={cardStyles.renderCardContainer}>
    {post.isRepost && <Text style={cardStyles.repostIndicator}>🔄 Repost</Text>}
    <View style={cardStyles.cardContent}>
      <View style={cardStyles.scrollableContent}>
        <View style={cardStyles.authorContainer}>
          <Image source={{ uri: post.author.avatar }} style={cardStyles.avatar} />
          <View style={cardStyles.authorInfo}>
            {!!post.author.name && (
              <Text style={cardStyles.displayName} numberOfLines={1}>
                {post.author.name}
              </Text>
            )}
            <Text style={cardStyles.handle} numberOfLines={1}>
              @{post.author.handle}
            </Text>
          </View>
        </View>

        {!!post.text && <Text style={cardStyles.postText}>{post.text}</Text>}
        <Images images={post.images} />
        {post.embedded && <Embedded post={post.embedded} />}
      </View>

      <View style={cardStyles.postFooter}>
        <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL(post.url)}>
          <Text style={[cardStyles.dateText, cardStyles.linkText]}>
            {post.createdAt
              ? new Date(post.createdAt).toLocaleString(undefined, DATE_FORMAT)
              : 'Open the post'}
          </Text>
        </TouchableOpacity>
        <View style={cardStyles.statsContainer}>
          <Text style={cardStyles.statText}>💬 {post.replies}</Text>
          <Text style={cardStyles.statText}>🔁 {post.reposts}</Text>
          <Text style={cardStyles.statText}>❤️ {post.likes}</Text>
        </View>
      </View>
    </View>
  </View>
));

PostCard.displayName = 'PostCard';
